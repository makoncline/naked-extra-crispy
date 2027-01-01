import { test, expect } from "@playwright/test";
import { mock } from "node:test";
import { env } from "../../src/env/server.mjs";
import { sendEmail } from "../../src/server/sendEmail";
import { createContextInner } from "../../src/server/trpc/context";
import { appRouter } from "../../src/server/trpc/router/_app";
import { cleanupTestUsers, setupDatabase } from "../setup/setup";

test("local email needs an explicit opt-in, including after a production build", async () => {
  const original = process.env;
  const transport = mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  const check = async (env: NodeJS.ProcessEnv, expectedCalls: number) => {
    process.env = env;
    transport.mock.resetCalls();
    await sendEmail({ subject: "Test", message: "Test Spot" });
    expect(transport.mock.callCount()).toBe(expectedCalls);
  };

  try {
    await check({ NODE_ENV: "development" }, 0);
    await check({ NODE_ENV: "production" }, 0);
    await check({ NODE_ENV: "development", EMAILS_ENABLED: "true" }, 1);
    await check({ NODE_ENV: "production", EMAILS_ENABLED: "true" }, 1);
    await check({ NODE_ENV: "test", EMAILS_ENABLED: "true" }, 0);
    await check({ NODE_ENV: "production", GITHUB_ACTIONS: "true", EMAILS_ENABLED: "true" }, 0);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" }, 0);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" }, 1);
    await check({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", EMAILS_ENABLED: "false" }, 0);
  } finally {
    process.env = original;
    transport.mock.restore();
  }
});

test("spot and rating emails give the details and link to the saved entry", async ({ page }) => {
  const { user, session } = await setupDatabase();
  const original = process.env;
  const emails: URLSearchParams[] = [];
  const transport = mock.method(globalThis, "fetch", async (url: string) => {
    emails.push(new URL(url).searchParams);
    return new Response(null, { status: 204 });
  });

  try {
    const caller = appRouter.createCaller(
      await createContextInner({ session: { user, expires: session.expires.toISOString() } })
    );
    process.env = { ...original, NODE_ENV: "production", GITHUB_ACTIONS: "false", EMAILS_ENABLED: "true" };
    const name = "Jo's Wings & Grill";
    const address = "123 Main St, Denver, CO";
    const spot = await caller.auth.createSpot({
      name,
      address,
      city: "Denver",
      state: "CO",
      placeId: user.id,
      lat: 39.74,
      lng: -104.99,
    });
    const rate = (review: string) => caller.auth.createWing({
      spotId: spot.id,
      rating: 6,
      review,
      mainImageId: "main",
      drumImageId: null,
      flatImageId: null,
    });
    const review = "Crispy & hot.\n\nWould order <b>again</b>!";
    const wing = await rate(review);
    expect(emails).toHaveLength(2);

    const spotUrl = new URL(`/spots/${spot.id}`, env.NEXT_PUBLIC_BASE_URL).href;
    const ratingUrl = new URL(`/wings/${wing.id}`, env.NEXT_PUBLIC_BASE_URL).href;
    const place = emails[0]!;
    expect(place.get("subject")).toBe(`New spot · ${name} · Denver, CO`);
    expect(place.get("message")).toBe(`Test User added ${name}.\n${address}\n\n${spotUrl}`);
    await page.setContent(place.get("html")!);
    await expect(page.locator("body")).toContainText(`Test User added ${name}.`);
    await expect(page.locator("body")).toContainText(address);
    await expect(page.getByRole("link", { name: "View spot" })).toHaveAttribute("href", spotUrl);

    const rating = emails[1]!;
    const summary = `Test User rated ${name} 6/10.\nDenver, CO`;
    expect(rating.get("subject")).toBe(`6/10 at ${name} · Denver, CO`);
    expect(rating.get("message")).toBe(`${summary}\n\n${review}\n\n${ratingUrl}`);
    await page.setContent(rating.get("html")!);
    await expect(page.locator("body")).toContainText(`Test User rated ${name} 6/10.`);
    await expect(page.locator("body")).toContainText(review);
    await expect(page.getByRole("link", { name: "View rating and photos" })).toHaveAttribute("href", ratingUrl);

    const noComment = await rate("  ");
    expect(emails[2]?.get("message")).toBe(
      `${summary}\n\n${new URL(`/wings/${noComment.id}`, env.NEXT_PUBLIC_BASE_URL).href}`
    );

    const longReview = "Very crispy 🍗 ".repeat(200).trim();
    const longRating = await rate(longReview);
    expect(emails[3]?.has("html")).toBe(false);
    expect(emails[3]?.get("message")).toBe(
      `${summary}\n\n${longReview}\n\n${new URL(`/wings/${longRating.id}`, env.NEXT_PUBLIC_BASE_URL).href}`
    );
  } finally {
    process.env = original;
    transport.mock.restore();
    await cleanupTestUsers(user.id);
  }
});
