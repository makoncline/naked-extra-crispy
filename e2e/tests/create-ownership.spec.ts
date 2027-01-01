import { expect, test } from "@playwright/test";
import { mock } from "node:test";
import { appRouter } from "../../src/server/trpc/router/_app";
import { createContextInner } from "../../src/server/trpc/context";
import { cleanupTestUsers, setupOtherUserSessionDatabase } from "../setup/setup";

let cleanup: () => Promise<void> = async () => {};

test.afterEach(async () => {
  mock.restoreAll();
  await cleanup();
});

async function setupCaller(revalidate: (path: string) => Promise<void>) {
  const setup = await setupOtherUserSessionDatabase();
  cleanup = () => cleanupTestUsers(setup.creator.id, setup.otherUser.id);
  const delivery = mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));

  const caller = appRouter.createCaller(
    await createContextInner({
      revalidate,
      session: {
        expires: new Date(Date.now() + 1000 * 60 * 60).toISOString(),
        user: {
          id: setup.otherUser.id,
          name: setup.otherUser.name,
          email: setup.otherUser.email,
        },
      },
    })
  );
  return { setup, caller, delivery };
}

test("spot and rating ownership follows the session and no test notifications are sent", async () => {
  const revalidate = mock.fn(() => Promise.resolve());
  revalidate.mock.mockImplementationOnce(() => { throw new Error("Refresh failed"); });
  const { setup, caller, delivery } = await setupCaller(revalidate);

  const input = {
    name: "Session Owned Spot",
    city: "Session City",
    state: "CO",
    placeId: `place-${setup.otherUser.id}`,
    lat: 39.7392,
    lng: -104.9903,
    address: "123 Session St, Denver, CO",
  };

  const createdSpot = await caller.auth.createSpot(input);
  const refreshes = revalidate.mock.callCount();
  expect(refreshes).toBeGreaterThan(0);
  expect(await caller.auth.createSpot(input)).toEqual(createdSpot);
  expect(revalidate.mock.callCount()).toBe(refreshes);
  const spot = await caller.public.getSpot({ spotId: createdSpot.id });
  expect(spot.user.id).toBe(setup.otherUser.id);

  const wing = await caller.auth.createWing({
    spotId: setup.spot.id,
    review: "Session-owned rating with a real enough review for integration coverage.",
    rating: 8,
    mainImageId: "session-main-image",
    drumImageId: null,
    flatImageId: null,
  });

  expect(wing.user.id).toBe(setup.otherUser.id);

  const fetchedWing = await caller.public.getWing({ wingId: wing.id });
  expect(fetchedWing.user.id).toBe(setup.otherUser.id);
  await caller.public.sendFeedback({ email: "tester@example.com", message: "Test feedback" });
  expect(delivery.mock.callCount()).toBe(0);
});

test("a stalled page refresh still returns the saved rating exactly once", async () => {
  const stalled = Promise.withResolvers<void>();
  const revalidate = mock.fn((path: string) => path === "/" ? stalled.promise : Promise.resolve());
  const { setup, caller } = await setupCaller(revalidate);
  const spotId = setup.spot.id;

  const wing = await test.step("Save the rating within five seconds", () => caller.auth.createWing({
    spotId,
    review: "The skin stayed crispy even with extra sauce.",
    rating: 8,
    mainImageId: "stalled-refresh-image",
    drumImageId: null,
    flatImageId: null,
  }), { timeout: 5000 });

  const paths = revalidate.mock.calls.map(call => call.arguments[0]);
  expect(paths).toEqual(expect.arrayContaining(["/", "/map", `/spots/${spotId}`]));
  stalled.reject(new Error("Late refresh failure"));

  const spot = await caller.public.getSpot({ spotId });
  const saved = spot.wings.filter(rating => rating.user.id === setup.otherUser.id);
  expect(saved.map(rating => rating.id)).toEqual([wing.id]);
});
