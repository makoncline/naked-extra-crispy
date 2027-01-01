import { createClient } from "@libsql/client";
import { expect, test as base } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../../src/env/server.mjs";
import { socialRouter } from "../../src/server/trpc/router/social";
import { siteConfig } from "../../src/siteConfig";

const admin = siteConfig.adminUserIds[0]!;
const prost = "cmxq7m8tg000008l6wxvar9v4";

const test = base.extend<{ prisma: PrismaClient }>({
  prisma: async ({}, run) => {
    const dir = mkdtempSync(join(tmpdir(), "social-queue-"));
    const url = `file:${join(dir, "queue.db")}`;
    const db = createClient({ url });
    const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url }) });
    try {
      await db.executeMultiple(readFileSync("prisma/migrations/20240420171055_init_sqlite/migration.sql", "utf8"));
      await prisma.user.createMany({ data: [{ id: admin }, { id: "visitor" }] });
      await run(prisma);
    } finally {
      await prisma.$disconnect();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
});

async function rate(
  prisma: PrismaClient,
  id: string,
  day: number,
  { userId = admin, name = id, placeless, posted }: {
    userId?: string; name?: string; placeless?: boolean; posted?: string;
  } = {}
) {
  const wingId = `wing-${id}`;
  const place = { id: `place-${id}`, name, city: "Golden", state: "CO", lat: 39.77, lng: -105.14 };
  await prisma.spot.create({
    data: {
      id, name: "Spot name", city: "Golden", state: "CO", userId: admin,
      place: placeless ? undefined : { create: place },
      wings: { create: {
        id: wingId, userId, review: "Good wings", rating: 8, createdAt: new Date(Date.UTC(2026, 0, day)),
        socialPosts: posted ? { create: { type: posted } } : undefined,
      } },
    },
  });
  await prisma.image.create({ data: { userId, spotId: id, wingId, key: id, type: "main" } });
}

async function nextPost(prisma: PrismaClient, type: "ig-post" | "ig-story") {
  const caller = socialRouter.createCaller({ prisma, headers: { authorization: env.AUTH_TOKEN }, session: null });
  const changes = () => prisma.$queryRaw`SELECT total_changes()`;
  const before = await changes();
  const post = await caller.getNextWingSocialPostData({ type });
  expect(await changes()).toEqual(before);
  return post;
}

test("closed, moved, mobile, placeless and unlisted ratings never enter the queue", async ({ prisma }) => {
  await rate(prisma, "clmtxv47c0005mh0811uwasff", 1);
  await rate(prisma, "clcy2781w0001l808532e5h27", 2);
  await rate(prisma, "clq5bmy6b0004l5087xhwdd3u", 3);
  await rate(prisma, "placeless", 4, { placeless: true });
  await rate(prisma, "clfcxcx0v0006mf085xtaigbh", 5, { name: "New York" });
  await rate(prisma, "clef07mg20001lf08o9q69f34", 6, { name: "zzzzz" });
  expect(await nextPost(prisma, "ig-post")).toBeNull();

  await rate(prisma, prost, 7, { name: "Prost" });
  const post = await nextPost(prisma, "ig-post");
  expect(post).toMatchObject({
    id: `wing-${prost}`, name: "Prost", city: "Wheat Ridge", state: "CO", lat: 39.77, lng: -105.14,
  });
  expect(post?.caption).toContain("Wheat Ridge, CO");
  expect(post?.caption).toContain("Prost");
});

test("each type returns the oldest unposted admin rating without writing", async ({ prisma }) => {
  await rate(prisma, "visitor-rating", 1, { userId: "visitor" });
  await rate(prisma, "newest", 4);
  await rate(prisma, "post-only", 2, { posted: "ig-post" });
  await rate(prisma, "story-only", 3, { posted: "ig-story" });
  expect((await nextPost(prisma, "ig-post"))?.id).toBe("wing-story-only");
  expect((await nextPost(prisma, "ig-story"))?.id).toBe("wing-post-only");
});
