import { devices, expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { cityGuideFor } from "../../src/lib/cityGuides";

const guide = "/cities/co/denver";
const denver = ["Cherry Creek Grill", "Mile High Pub"];
const ranked = [...denver, "Prost", "ShaWING"];
const seededSpots = /Cherry Creek Grill|Mile High Pub|Prost|ShaWING|Park Burger/;
const schedule = "https://www.bestwingsdenver.com/home";

test.use({ userAgent: devices["Pixel 5"].userAgent, viewport: { width: 390, height: 844 } });

async function stubMaps(page: Page) {
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
    path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript",
  }));
}

test("the Denver area includes the airport and stops at 15 miles for other Colorado cities", () => {
  const airport = { city: "Denver", state: "CO", numWings: 1, place: { lat: 39.8561, lng: -104.6737 } };
  expect(cityGuideFor(airport)).toBe("denver");
  expect(cityGuideFor({ ...airport, place: null })).toBe("denver");
  expect(cityGuideFor({ ...airport, numWings: 0 })).toBeUndefined();

  const nearby = { ...airport, city: "Thornton", place: { lat: 39.956, lng: -104.9903 } };
  expect(cityGuideFor(nearby)).toBe("denver");
  expect(cityGuideFor({ ...nearby, place: { lat: 39.9561, lng: -104.9903 } })).toBeUndefined();
  expect(cityGuideFor({ ...nearby, state: "KS" })).toBeUndefined();
  expect(cityGuideFor({ ...nearby, numWings: 0 })).toBeUndefined();
  expect(cityGuideFor({ ...nearby, place: null })).toBeUndefined();
});

test.describe("static Denver guide", () => {
  test.use({ javaScriptEnabled: false });

  test("serves the full ranking and the canonical guide without JavaScript", async ({ page, baseURL }) => {
    await page.goto(guide + "?c=smoke");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Best wings in Denver and nearby cities");
    await expect(page.getByText(/within 15 miles of downtown Denver/)).toBeVisible();
    await expect(page.getByText("2 in Denver · 1 nearby · 1 mobile")).toBeVisible();
    await expect(page.locator("article h3")).toHaveText(ranked);
    await expect(page.getByText("Directions · 3801 Crossing Dr, Wheat Ridge")).toBeVisible();
    const truck = page.getByRole("article").filter({ hasText: "ShaWING" });
    await expect(truck.getByRole("link", { name: /Check schedule/ })).toHaveAttribute("href", schedule);
    await expect(truck.getByRole("link", { name: /Google Maps/ })).toHaveCount(0);
    await expect(page).toHaveTitle("Best wings in the Denver area (4 spots) | Naked Extra Crispy");
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + guide);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", baseURL + guide);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    const labels = await page.locator('article a[href$="#results"]').allTextContents();
    const ratings = labels.reduce((total, label) => total + parseInt(label, 10), 0);
    expect(description).toContain(`${ratings} ratings for Buffalo wings at 4 spots in the Denver area`);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);
    const list = JSON.parse(await page.locator("#carousel-jsonld").innerText());
    expect(list.itemListElement).toMatchObject([
      { position: 1, url: baseURL + "/spots/cherry-creek-grill" },
      { position: 2, url: baseURL + "/spots/mile-high-pub" },
      { position: 3, url: baseURL + "/spots/cmxq7m8tg000008l6wxvar9v4" },
      { position: 4, url: baseURL + "/spots/clq5bmy6b0004l5087xhwdd3u" },
    ]);
  });
});

test("the guide map lists fixed spots and offers a schedule for a mobile search", async ({ page }) => {
  await stubMaps(page);
  await page.goto(guide);
  await expect(page.getByText("Map shows fixed locations.")).toBeVisible();
  await page.getByRole("link", { name: "Show map" }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("group", { name: "Spots in view" });
  await expect(list.getByRole("button").filter({ hasText: seededSpots })).toHaveText([
    /Cherry Creek Grill/, /Mile High Pub/, /Prost.*Wheat Ridge/,
  ]);
  await page.getByRole("button", { name: "Search and filters" }).click();
  await page.getByRole("combobox", { name: "Name" }).fill("ShaWING");
  await page.getByRole("option", { name: /ShaWING/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /no fixed location/ })).toBeVisible();
  const card = page.getByRole("article");
  await expect(card.getByRole("link", { name: /Check schedule/ })).toHaveAttribute("href", schedule);
  await expect(card.getByRole("link", { name: "Directions" })).toHaveCount(0);
});

test("the copy confirmation fits above the map notice on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(guide);
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      share: { value: undefined },
      clipboard: { value: { writeText: async () => {} } },
    });
  });
  await page.getByRole("button", { name: "Share guide" }).click();
  const copied = page.getByText("Link copied");
  await expect(copied).toBeVisible();
  const message = (await copied.boundingBox())!;
  const notice = (await page.getByText("Map shows fixed locations.").boundingBox())!;
  expect(message.y + message.height).toBeLessThan(notice.y);
});

test("manual filters count as engagement and survive a map trip with location enabled", async ({ page, context }) => {
  await context.setGeolocation({ latitude: 37.77, longitude: -122.42 });
  await context.grantPermissions(["geolocation"]);
  await stubMaps(page);
  const events: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/visits")) events.push(request.postDataJSON().event);
  });
  const tagged = guide + "?c=denver-filters";
  await page.goto(tagged);
  await expect.poll(() => events).toEqual(["visit"]);
  const city = page.getByRole("button", { name: "Denver only" });
  const multiple = page.getByRole("button", { name: "2+ ratings" });
  const metadata = page.locator('meta[property="og:description"]');
  const description = await metadata.getAttribute("content");
  const ranking = await page.locator("#carousel-jsonld").innerText();
  await multiple.click();
  await expect.poll(() => events).toEqual(["visit", "engaged"]);
  await expect(page.locator("article h3")).toHaveText(["Cherry Creek Grill", "Prost"]);
  await expect(page.getByText("1 in Denver · 1 nearby")).toBeVisible();
  const map = page.getByRole("link", { name: "Show map" });
  const href = await map.getAttribute("href");
  expect(new URL(href!, page.url()).searchParams.get("filters")).toBe(
    JSON.stringify({ city: "Denver area", multipleRatings: true })
  );
  await city.click();
  await expect(city).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("article h3")).toHaveText(["Cherry Creek Grill"]);
  await expect(page.getByText("1 in Denver · 0 nearby")).toBeVisible();
  await expect(page).toHaveURL(tagged);
  await expect(page).toHaveTitle("Best wings in the Denver area (4 spots) | Naked Extra Crispy");
  await expect(metadata).toHaveAttribute("content", description!);
  expect(await page.locator("#carousel-jsonld").innerText()).toBe(ranking);
  await map.click();
  await expect(page.getByRole("article")).toContainText("mi away");
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Cherry Creek Grill");
  await expect(multiple).toHaveAttribute("aria-pressed", "true");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    filters: JSON.stringify({ city: "Denver", multipleRatings: true }), sortBy: "rating",
  });
  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("group", { name: "Spots in view" });
  await expect(list.getByRole("button").filter({ hasText: seededSpots })).toHaveText([/Cherry Creek Grill/]);
  await page.goBack();
  await expect(page).toHaveURL(tagged);
  await expect(city).toHaveAttribute("aria-pressed", "true");
  await expect(multiple).toHaveAttribute("aria-pressed", "true");
  await multiple.click();
  await expect(page.locator("article h3")).toHaveText(denver);
  expect(events).toEqual(["visit", "engaged"]);
});

test("Back from a spot restores the filter and the footer opens the full guide", async ({ page, baseURL }) => {
  const tagged = guide + "?c=denver-spot";
  await page.goto(tagged + "#results");
  const city = page.getByRole("button", { name: "Denver only" });
  const headings = page.locator("article h3");
  await city.click();
  await expect(headings).toHaveText(denver);
  await expect(page).toHaveURL(tagged);
  await page.getByRole("link", { name: "Mile High Pub", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mile High Pub");

  await page.goBack();
  await expect(page).toHaveURL(tagged);
  await expect(city).toHaveAttribute("aria-pressed", "true");
  await expect(headings).toHaveText(denver);
  await page.getByRole("contentinfo").getByRole("link", { name: "Denver wing guide" }).click();
  await expect(page).toHaveURL(guide);
  await expect(city).toHaveAttribute("aria-pressed", "false");
  await expect(headings).toHaveText(ranked);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + guide);

  await page.goBack();
  await expect(page).toHaveURL(tagged);
  await expect(city).toHaveAttribute("aria-pressed", "true");
  await expect(headings).toHaveText(denver);
});

test("the directory offers both Denver and the rated Denver area", async ({ page }) => {
  await page.goto("/spots");
  const city = page.getByRole("combobox", { name: "City" });
  for (const name of ["Denver area", "Denver"]) {
    await city.click();
    await page.getByRole("option", { name, exact: true }).click();
    await expect(city).toHaveText(name);
    const headings = page.locator("article h3").filter({ hasText: seededSpots });
    await expect(headings).toHaveText(name === "Denver" ? denver : ranked);
  }
});
