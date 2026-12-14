import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const mapsScript = "https://maps.googleapis.com/maps/api/js**";
const route = "/map?filters=" + encodeURIComponent(JSON.stringify({ name: "Lake" }));

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openMap(page: Page) {
  await page.route(mapsScript, (request) => request.fulfill({
    path: path.join(__dirname, "../setup/maps.js"),
    contentType: "application/javascript",
  }));
  await page.goto(route);
}

test("zooming into a group keeps the card, list, filters and directions in sync", async ({ page }) => {
  await openMap(page);
  const card = page.getByRole("article");
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await expect(page.getByText("3 in view")).toBeVisible();
  await button(/Explore 2 spots/).tap();
  await expect(page.getByText("2 in view")).toBeVisible();
  await button(/Lake Tavern, 7.0 out of 10/).tap();
  await expect(card.getByRole("heading")).toHaveText("Lake Tavern");
  await expect(card.getByRole("link", { name: "Directions" })).toHaveAttribute(
    "href", /destination_place_id=lake-tavern/
  );
  await button("List").tap();
  const list = page.getByRole("group", { name: "Spots in view" });
  await expect(list.getByRole("button")).toHaveCount(2);
  await list.getByRole("button", { name: /Lake Wings/ }).tap();
  await expect(card.getByRole("heading")).toHaveText("Lake Wings");
  await button("Next spot").tap();
  await expect(card.getByRole("heading")).toHaveText("Lake Tavern");
  await button("8+ score").tap();
  await expect(page.getByText("1 in view")).toBeVisible();
  await button("2+ ratings").tap();
  await expect(card.getByText("2 ratings")).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("filters")).toContain("multipleRatings");
  await page.reload();
  await expect(button("2+ ratings")).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("heading")).toHaveText("Lake Wings");
  await card.getByRole("link", { name: "Read ratings" }).tap();
  await expect(page).toHaveURL(/\/spots\/lake-wings#results$/);
});

test("neighborhood zoom separates nearby scores into stable tap targets", async ({ page }) => {
  await openMap(page);
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const group = button(/Explore 2 spots/);
  await expect(group).toBeVisible();
  for (let zoom = 8; zoom < 11; zoom++) await button("Zoom in").tap();
  await expect(group).toBeVisible();
  await button("Zoom in").tap();
  await expect(group).toHaveCount(0);
  await expect(button(/out of 10/)).toHaveCount(3);
  const wings = button(/Lake Wings, 8.5 out of 10/);
  const tavern = button(/Lake Tavern, 7.0 out of 10/);
  const first = (await wings.boundingBox())!;
  const second = (await tavern.boundingBox())!;
  expect(Math.abs(first.x - second.x) >= 46 || Math.abs(first.y - second.y) >= 44).toBe(true);
  const heading = page.getByRole("article").getByRole("heading");
  await tavern.tap();
  await expect(heading).toHaveText("Lake Tavern");
  await wings.tap();
  await expect(heading).toHaveText("Lake Wings");
  expect(await wings.boundingBox()).toEqual(first);
  expect(await tavern.boundingBox()).toEqual(second);
  await button("Zoom out").tap();
  await expect(group).toBeVisible();
});

test("location centers the map and sorts by distance", async ({ page, context }) => {
  await context.setGeolocation({ latitude: 42.88, longitude: -78.869 });
  await context.grantPermissions(["geolocation"]);
  await openMap(page);
  await expect(page.getByRole("img", { name: "Your location" })).toBeAttached();
  await expect(page.getByRole("button", { name: "Within 3 mi" })).toBeVisible();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Lake Tavern");
  await expect(page.getByText("2 in view")).toBeVisible();
});

test("visitors can expand an empty nearby search without losing their rating filters", async ({ page, context }) => {
  await context.setGeolocation({ latitude: 42.88, longitude: -78.78 });
  await context.grantPermissions(["geolocation"]);
  await openMap(page);
  await page.getByRole("button", { name: "8+ score" }).tap();
  await page.getByRole("button", { name: "Expand to 10 mi" }).tap();
  await expect(page.getByText("1 in view")).toBeVisible();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Lake Wings");
});

test("the state picker and list still work when the maps script fails", async ({ page }) => {
  await page.route(mapsScript, (request) => request.abort());
  await page.goto(route);
  await expect(page.getByText(/Street map unavailable/)).toBeVisible();
  await page.getByRole("button", { name: /New York 3/ }).click();
  await page.getByRole("button", { name: /Lake Wings/ }).click();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Lake Wings");
});
