import { expect, test } from "@playwright/test";

test.describe("review HTML", () => {
  test.use({ javaScriptEnabled: false });

  test("equal scores at the same spot have distinct UTC dates and the corrected city", async ({ page }) => {
    const spot = "/spots/cmxq7m8tg000008l6wxvar9v4";
    for (const year of [2022, 2023]) {
      const date = `6/1/${year}`;
      await page.goto(spot);
      const rating = page.getByRole("article").filter({ hasText: date });
      await rating.getByRole("link", { name: "View rating permalink" }).click();
      await expect(page).toHaveTitle(`Prost in Wheat Ridge, CO wing review – 6/10 (${date}) | Naked Extra Crispy`);
      await expect(page.getByText("Wheat Ridge, CO", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "All Denver area wing spots" })).toHaveAttribute("href", "/cities/co/denver");
      const timestamp = page.locator("article time");
      await expect(timestamp).toHaveText(date);
      await expect(timestamp).toHaveAttribute("datetime", `${year}-06-01T00:00:00.000Z`);
      if (year === 2023) {
        await expect(page.locator("article p")).toHaveCount(0);
        await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Prost in Wheat Ridge, CO.*6\/10/);
      } else {
        await expect(page.getByText("The pepper sauce stood out.")).toBeVisible();
      }
    }
  });

  test("the truck has a schedule, guide and rating link without directions", async ({ page }) => {
    const spot = "/spots/clq5bmy6b0004l5087xhwdd3u";
    await page.goto(spot);
    await page.getByRole("link", { name: "View rating permalink" }).click();
    await expect(page).toHaveTitle("ShaWING in the Denver area wing review – 5/10 (6/1/2022) | Naked Extra Crispy");
    await expect(page.getByText("Mobile · Denver area · Locations vary")).toBeVisible();
    await expect(page.getByRole("link", { name: "Check schedule for ShaWING" }))
      .toHaveAttribute("href", "https://www.bestwingsdenver.com/home");
    await expect(page.getByRole("link", { name: /Google Maps|Directions/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "All Denver area wing spots" })).toHaveAttribute("href", "/cities/co/denver");
    await expect(page.getByRole("link", { name: "Add rating" })).toHaveAttribute("href", spot + "/addWing");
  });

  test("closed reviews link back to the archive without a guide or active actions", async ({ page }) => {
    const spot = "/spots/clmtxv47c0005mh0811uwasff";
    await page.goto(spot);
    await page.getByRole("link", { name: "View rating permalink" }).click();
    await expect(page).toHaveTitle("Park Burger - RiNo (closed) wing review – 8/10 | Naked Extra Crispy");
    await expect(page.locator('link[rel="canonical"], meta[property="og:url"]')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByText("This location has closed.")).toBeVisible();
    await expect(page.getByRole("main").getByRole("link")).toHaveText(["View spot"]);
    await expect(page.getByRole("link", { name: "View spot" })).toHaveAttribute("href", spot);
  });
});

test("a visitor who lands on a review can open tracked directions to the restaurant", async ({ page, context }) => {
  await context.route("https://www.google.com/maps/**", (route) => route.fulfill({ body: "Map" }));
  await page.goto("/spots/bridge-grill");
  const href = await page.getByRole("link", { name: "View rating permalink" }).getAttribute("href");
  const visit = page.waitForResponse((response) =>
    response.url().endsWith("/api/visits") && response.request().postDataJSON().landing === "wing"
  );
  await page.goto(`${href}?c=review-test`);
  const data = (await visit).request().postDataJSON();
  expect(data).toMatchObject({ event: "visit", campaign: "review-test" });
  await expect(page.getByRole("link", { name: "All New York City wing spots" })).toHaveAttribute("href", "/cities/ny/new-york-city");
  await expect(page.getByText("Brooklyn, NY", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "View spot" })).toHaveAttribute("href", "/spots/bridge-grill");
  await expect(page.getByRole("link", { name: "Add rating" })).toHaveAttribute("href", "/spots/bridge-grill/addWing");
  const maps = page.waitForResponse("**/api/visits");
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Directions to Bridge Grill in Google Maps" }).click();
  const destination = await popup;
  await expect(destination).toHaveURL(/google\.com\/maps\/dir\/.*destination_place_id=bridge-grill/);
  expect(new URL(destination.url()).searchParams.get("destination")).toBe("Bridge Grill, Brooklyn, NY");
  await destination.close();
  expect((await maps).request().postDataJSON()).toEqual({ ...data, event: "maps" });
});
