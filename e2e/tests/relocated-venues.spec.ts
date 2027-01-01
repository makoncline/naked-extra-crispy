import { createClient } from "@libsql/client";
import { expect, test as base } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { appRouter } from "../../src/server/trpc/router/_app";

const stout = {
  oldSpotId: "clcy2781w0001l808532e5h27",
  oldStreet: "133 W 33rd St",
  input: {
    name: "Stout NYC", city: "Manhattan", state: "NY",
    placeId: "ChIJJ91wx65ZwokRnjW2e69Imic",
    address: "215 W 35th St, New York, NY 10001, USA",
    lat: 40.752069, lng: -73.9907953,
  },
};
const trionas = {
  oldSpotId: "clmzktcmy0000mj088zlw2s5j",
  oldStreet: "192 3rd Ave",
  input: {
    name: "Triona's On Third", city: "Manhattan", state: "NY",
    placeId: "ChIJu1ihgZ9ZwokRPvmn_Z9U84Q",
    address: "190 3rd Ave, New York, NY 10003, USA",
    lat: 40.7354827, lng: -73.985978,
  },
};
const peckish = {
  oldSpotId: "cm2m7uzii0001w94773u9kviy",
  oldStreet: "1320 College Ave",
  input: {
    name: "Peckish Pizza and Wings - Boulder", city: "Boulder", state: "CO",
    placeId: "ChIJy_u6mIPta4cRA41jjnW3KpU",
    address: "1119 13th St, Boulder, CO 80302, USA",
    lat: 40.0076426, lng: -105.2765195,
  },
};

const test = base.extend<{ url: string; prisma: PrismaClient; deliveries: () => number }>({
  url: async ({}, run) => {
    const dir = mkdtempSync(join(tmpdir(), "relocated-venues-"));
    const url = `file:${join(dir, "spots.db")}`;
    const db = createClient({ url });
    try {
      await db.executeMultiple(readFileSync("prisma/migrations/20240420171055_init_sqlite/migration.sql", "utf8"));
      await run(url);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  prisma: async ({ url }, run) => {
    const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url }) });
    try {
      await prisma.user.createMany({ data: [{ id: "reviewer" }, { id: "visitor" }] });
      await run(prisma);
    } finally {
      await prisma.$disconnect();
    }
  },
  deliveries: [async ({}, run) => {
    const env = process.env;
    const transport = mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
    try {
      process.env = { ...env, NODE_ENV: "development", EMAILS_ENABLED: "true", GITHUB_ACTIONS: "false" };
      await run(() => transport.mock.callCount());
    } finally {
      process.env = env;
      transport.mock.restore();
    }
  }, { auto: true }],
});

function visitor(prisma: PrismaClient) {
  return appRouter.createCaller({
    prisma, headers: undefined,
    session: { user: { id: "visitor" }, expires: new Date(Date.now() + 3600_000).toISOString() },
  });
}

function seedArchive(prisma: PrismaClient, { oldSpotId, oldStreet, input }: typeof stout) {
  const { name, city, state, placeId } = input;
  return prisma.spot.create({
    data: {
      id: oldSpotId, userId: "reviewer", name, city, state,
      place: { create: { id: placeId, name, city, state, address: oldStreet, lat: 40.75, lng: -73.99 } },
      wings: { create: { userId: "reviewer", review: "The original wings", rating: 9 } },
    },
    include: { place: true, wings: true },
  });
}

for (const move of [stout, trionas, peckish]) {
  test(`${move.input.name} keeps its history on concurrent adds from separate connections`, async ({ prisma, deliveries, url }) => {
    const { oldSpotId, input } = move;
    const before = await seedArchive(prisma, move);
    const caller = visitor(prisma);
    const other = new PrismaClient({ adapter: new PrismaLibSql({ url }) });
    await other.$connect();
    const results = await Promise.allSettled([
      caller.auth.createSpot({ ...input, lng: input.lng + 0.0001 }),
      visitor(other).auth.createSpot(input),
    ]).finally(() => other.$disconnect());
    const [first, second] = results;
    if (first.status === "rejected") throw first.reason;
    if (second.status === "rejected") throw second.reason;
    const added = first.value;
    expect(added.id).not.toBe(oldSpotId);
    expect(second.value).toEqual(added);
    expect(await caller.auth.createSpot(input)).toEqual(added);
    expect(deliveries()).toBe(1);
    expect(await prisma.spot.count()).toBe(2);
    expect(await prisma.spot.findUnique({
      where: { id: oldSpotId }, include: { place: true, wings: true },
    })).toEqual({ ...before, place: { ...before.place, id: `archived:${input.placeId}` } });

    const { placeId, ...details } = input;
    expect(await caller.public.getSpot({ spotId: added.id })).toMatchObject({
      user: { id: "visitor" }, name: input.name, city: input.city, state: input.state,
      place: { ...details, id: placeId }, wings: [], numWings: 0,
    });
    expect(await caller.public.getSpot({ spotId: oldSpotId })).toMatchObject({
      venue: { closed: true }, place: null, wings: [{ review: "The original wings", rating: 9 }],
    });
  });
}

test("the archive cannot move on stale, forged or unsigned requests", async ({ prisma, deliveries }) => {
  const before = await seedArchive(prisma, stout);
  const { input } = stout;
  const anonymous = appRouter.createCaller({ prisma, headers: undefined, session: null });
  await expect(anonymous.auth.createSpot(input)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  for (const change of [
    { address: stout.oldStreet }, { address: input.address + " fake" },
    { lat: 40.75 }, { lng: -73.99 }, { name: "Other" }, { city: "Brooklyn" }, { state: "NJ" },
    { placeId: `archived:${input.placeId}` }, { placeId: "" },
  ]) {
    await expect(visitor(prisma).auth.createSpot({ ...input, ...change })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  }
  expect(await prisma.place.findMany()).toEqual([before.place]);
  expect(deliveries()).toBe(0);
});

test("a different closed spot that holds the same Google ID stays intact", async ({ prisma, deliveries }) => {
  const before = await seedArchive(prisma, { ...stout, oldSpotId: "clmtxv47c0005mh0811uwasff" });
  await expect(visitor(prisma).auth.createSpot(stout.input)).rejects.toThrow();
  expect(await prisma.place.findMany()).toEqual([before.place]);
  expect(deliveries()).toBe(0);
});

test("an existing archive ID cannot be overwritten or returned as the current spot", async ({ prisma, deliveries }) => {
  await seedArchive(prisma, stout);
  await seedArchive(prisma, {
    ...trionas, input: { ...trionas.input, placeId: `archived:${stout.input.placeId}` },
  });
  const before = await prisma.place.findMany({ orderBy: { id: "asc" } });
  await expect(visitor(prisma).auth.createSpot(stout.input)).rejects.toThrow();
  expect(await prisma.place.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  expect(deliveries()).toBe(0);
});

test("a unique constraint failure on the new place rolls back both writes", async ({ prisma, deliveries }) => {
  const before = await seedArchive(prisma, stout);
  await prisma.$executeRaw`CREATE UNIQUE INDEX fail_new_place ON Place(name)`;
  await expect(visitor(prisma).auth.createSpot(stout.input)).rejects.toThrow();
  expect(await prisma.spot.count()).toBe(1);
  expect(await prisma.place.findMany()).toEqual([before.place]);
  expect(deliveries()).toBe(0);
});

test("unlisted spots stay out of active results and reject duplicate adds and ratings", async ({ prisma }) => {
  const caller = visitor(prisma);
  const active = await caller.auth.createSpot({ ...stout.input, placeId: "active", name: "New York Wings" });
  for (const { spotId, name } of [
    { spotId: "clfcxcx0v0006mf085xtaigbh", name: "New York" },
    { spotId: "clef07mg20001lf08o9q69f34", name: "zzzzz" },
  ]) {
    const placeId = `place-${spotId}`;
    const details = { name, city: "New York", state: "NY", address: "New York, NY", lat: 40.71, lng: -74 };
    await prisma.spot.create({
      data: {
        id: spotId, userId: "reviewer", name, city: details.city, state: details.state,
        place: { create: { id: placeId, ...details } },
      },
    });
    expect(await caller.public.getSpot({ spotId })).toMatchObject({
      place: null, venue: { unlisted: true }, numWings: 0,
    });
    await expect(caller.auth.createSpot({ ...details, placeId, name: "Changed" }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.auth.createWing({
      spotId, review: "Test rating", rating: 8,
      mainImageId: "test-photo", drumImageId: null, flatImageId: null,
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  }
  expect(await caller.public.getAllSpots()).toMatchObject([{ id: active.id, numWings: 0 }]);
});

test("an ordinary duplicate returns the first spot without a second notification", async ({ prisma, deliveries }) => {
  const caller = visitor(prisma);
  const input = { ...stout.input, placeId: "another-google-id", name: "Another venue" };
  const created = await caller.auth.createSpot(input);
  expect(await caller.auth.createSpot({ ...input, name: "Changed" })).toEqual(created);
  expect(await prisma.spot.count()).toBe(1);
  expect(deliveries()).toBe(1);
});
