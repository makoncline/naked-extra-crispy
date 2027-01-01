import { expect, test } from "@playwright/test";
import { createContextInner } from "../../src/server/trpc/context";
import { appRouter } from "../../src/server/trpc/router/_app";

const closedId = "clmtxv47c0005mh0811uwasff";
const closedPath = `/spots/${closedId}`;

test.describe("inactive venue HTML", () => {
  test.use({ javaScriptEnabled: false });

  test("unverified addresses have a way back without advertising a restaurant", async ({ page, request }) => {
    const path = "/spots/clef07mg20001lf08o9q69f34";
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toContain(path);
    for (const url of [path, `${path}/addWing`]) {
      const response = await page.goto(url);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("This spot is unlisted");
      await expect(page.getByRole("link", { name: "Back to spots" })).toHaveAttribute("href", "/spots");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await expect(page.locator('link[rel="canonical"], meta[property="og:url"], script[type="application/ld+json"]')).toHaveCount(0);
      await expect(page.locator('form, button, a[href*="google.com/maps"], a[href$="/addWing"]')).toHaveCount(0);
      expect(await response!.text()).not.toContain("Unverified entry");
    }
  });

  test("the spot and review still show the history but stay out of the sitemap", async ({ page, request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/spots/cherry-creek-grill");
    const main = page.getByRole("main");
    async function expectArchive() {
      await expect(main.getByRole("heading", { level: 1 })).toHaveText("Park Burger - RiNo");
      await expect(main.getByText("This location has closed.")).toBeVisible();
      await expect(main.getByText("The dry rub had a smoky finish.")).toBeVisible();
      await expect(main.getByRole("link", { name: /Google Maps|Directions|Add rating/ })).toHaveCount(0);
      await expect(main.getByRole("button", { name: /Sign in|Continue with Google/ })).toHaveCount(0);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      expect(sitemap).not.toContain(new URL(page.url()).pathname);
    }
    await page.goto(closedPath);
    await expectArchive();
    await main.getByRole("link", { name: "View rating permalink" }).click();
    await expect(page).toHaveURL(/\/wings\/[^/]+$/);
    await expectArchive();
  });
});

test("the closed rating form sends visitors back to the archive without sign-in", async ({ page }) => {
  await page.goto(`${closedPath}/addWing`);
  await expect(page.getByText(/This location has closed/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to spot" })).toHaveAttribute("href", closedPath);
  await expect(page.getByRole("button", { name: /Continue with Google|Submit/ })).toHaveCount(0);
});

test("a signed-in user cannot submit a rating for a closed spot", async () => {
  const caller = appRouter.createCaller(await createContextInner({
    session: { user: { id: "test-user-id" }, expires: new Date(Date.now() + 3600_000).toISOString() },
  }));
  await expect(caller.auth.createWing({
    spotId: closedId, review: "Test rating", rating: 8,
    mainImageId: "test-photo", drumImageId: null, flatImageId: null,
  })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "This location has closed." });
});
