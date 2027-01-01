import { devices, expect, test, type Page } from "@playwright/test";
import path from "node:path";

const nyc = "/cities/ny/new-york-city";
const ranked = [
  "Hudson House", "Astoria Bar", "Bridge Grill", "Ferry Pub",
  "Park Diner", "Court Pub", "Uptown Wings", "Market Tavern",
];

test.use({ userAgent: devices["Pixel 5"].userAgent, viewport: { width: 390, height: 844 } });

test("the homepage links to both guides and NYC lists only rated spots in rank order", async ({
  page, request, baseURL,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`<loc>${baseURL}${nyc}</loc>`);
  await page.goto("/");
  const guides = page.getByRole("navigation", { name: "Wing guides" });
  await expect(guides).toBeInViewport();
  await expect(guides.getByRole("link", { name: "Denver wing guide" })).toHaveAttribute("href", "/cities/co/denver");
  await guides.getByRole("link", { name: "New York City wing guide" }).click();
  await expect(page).toHaveURL(nyc);
  await expect(page).toHaveTitle("Best wings in New York City (8 spots) | Naked Extra Crispy");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + nyc);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", baseURL + nyc);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", baseURL + "/og-nyc.jpg");
  await expect(page.getByText("8 spots · 9 ratings · Highest scores first")).toBeVisible();
  await expect(page.locator("article h3")).toHaveText(ranked);
  const list = JSON.parse(await page.locator('script#carousel-jsonld').innerText());
  expect(list["@type"]).toBe("ItemList");
  expect(list.itemListElement).toEqual(ranked.map((name, i) => ({
    "@type": "ListItem", position: i + 1,
    url: `${baseURL}/spots/${name.toLowerCase().replaceAll(" ", "-")}`,
  })));
  const first = page.getByRole("article").first();
  await expect(first.getByText("Last rated in 2023")).toBeVisible();
  await expect(first.getByText(/Directions · New York, NY/)).toBeVisible();
  const brooklyn = page.getByRole("article").filter({ hasText: "Bridge Grill" });
  await expect(brooklyn.getByText("Last rated in 2022")).toBeVisible();
  await expect(brooklyn.getByText("Directions · 22 Front St, Brooklyn", { exact: true })).toBeVisible();
  await brooklyn.getByRole("link", { name: "Bridge Grill", exact: true }).click();
  const back = page.getByRole("link", { name: "All New York City wing spots" });
  await expect(back).toHaveAttribute("href", nyc);
  for (const id of ["college-pub", "new-pub"]) {
    await page.goto(`/spots/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(back).toHaveCount(0);
  }
});

test("a tagged NYC visit keeps its landing through reload and Google Maps directions", async ({
  page, context,
}) => {
  await context.route("https://www.google.com/maps/**", (route) => route.fulfill({ body: "Map" }));
  const events: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/visits")) events.push(request.postDataJSON().event);
  });
  const visit = page.waitForResponse("**/api/visits");
  await page.goto(nyc + "?c=nyc-test");
  const response = await visit;
  expect(response.status()).toBe(204);
  const data = response.request().postDataJSON();
  expect(data).toMatchObject({ landing: "nyc", campaign: "nyc-test", event: "visit" });
  await page.reload();
  const maps = page.waitForResponse("**/api/visits");
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Directions to Hudson House in Google Maps/ }).click();
  const destination = await popup;
  await expect(destination).toHaveURL(/google\.com\/maps\/dir\/.*destination_place_id=hudson-house/);
  await destination.close();
  expect((await maps).request().postDataJSON()).toEqual({ ...data, event: "maps" });
  expect(events).toEqual(["visit", "maps"]);
});

async function stubMaps(page: Page) {
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
    path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript",
  }));
}

test("the Denver guide keeps rating order when a distant location resolves", async ({ page, context }) => {
  await context.setGeolocation({ latitude: 37.77, longitude: -122.42 });
  await context.grantPermissions(["geolocation"]);
  await stubMaps(page);
  await page.goto("/cities/co/denver");
  await page.getByRole("link", { name: "Show map" }).click();
  await expect(page.getByRole("button", { name: /Denver area/ })).toBeVisible();
  const card = page.getByRole("article");
  await expect(card).toContainText("mi away");
  await expect(card.getByRole("heading")).toHaveText("Cherry Creek Grill");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    filters: JSON.stringify({ city: "Denver area" }), sortBy: "rating",
  });
});

test("the NYC guide and map can show only spots with multiple ratings", async ({ page }) => {
  await stubMaps(page);
  await page.goto(nyc);
  await page.getByRole("button", { name: "2+ ratings" }).click();
  await expect(page.getByText("1 spot · 2 ratings · Highest scores first")).toBeVisible();
  await expect(page.locator("article h3")).toHaveText(["Hudson House"]);
  await page.getByRole("link", { name: "Show map" }).click();
  await expect(page.getByRole("button", { name: /New York City/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "2+ ratings" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Hudson House");
});

test("the NYC map matches the guide and keeps the group through chip changes", async ({ page }) => {
  await stubMaps(page);
  await page.goto(nyc);
  await page.getByRole("link", { name: "Show map" }).click();
  const area = page.getByRole("button", { name: /New York City/ });
  await expect(area).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(params.get("filters")).toBe(JSON.stringify({ city: "New York City" }));
  expect(params.get("sortBy")).toBe("rating");
  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("group", { name: "Spots in view" });
  await expect(list.getByRole("button")).toHaveText(ranked.map((name) => new RegExp(name)));
  await page.getByRole("button", { name: "8+ score" }).click();
  await expect(list.getByRole("button")).toHaveCount(4);
  await page.getByRole("button", { name: "2+ ratings" }).click();
  await expect(list.getByRole("button")).toHaveText([/Hudson House/]);
  await area.click();
  await expect(area).toHaveCount(0);
  await expect(list.getByRole("button", { name: /Lake Wings/ })).toBeVisible();
});

test("the city selector offers grouped NYC alongside raw cities", async ({ page }) => {
  await page.goto("/spots");
  const city = page.getByRole("combobox", { name: "City" });
  await city.click();
  await page.getByRole("option", { name: "Brooklyn", exact: true }).click();
  await expect(page.locator("article h3")).toHaveText(["Bridge Grill", "New Pub"]);
  await city.click();
  await page.getByRole("option", { name: "New York City", exact: true }).click();
  await expect(page.locator("article h3")).toHaveText(ranked);
  await page.getByRole("combobox", { name: "Name" }).fill("Hudson");
  await expect(page.locator("article h3")).toHaveText(["Hudson House"]);
  await page.keyboard.press("Escape");
  await expect(city).toHaveText("New York City");
  await expect(page.locator("article h3")).toHaveText(ranked);
});

test("the city selector omits grouped NYC when only unrated spots match", async ({ page }) => {
  await page.goto("/spots?filters=" + encodeURIComponent(JSON.stringify({ name: "New " })));
  await expect(page.locator("article h3")).toHaveText(["New Cafe", "New Pub"]);
  await page.getByRole("combobox", { name: "City" }).click();
  await expect(page.getByRole("option", { name: "Brooklyn" })).toBeVisible();
  await expect(page.getByRole("option", { name: "New York City" })).toHaveCount(0);
});
