import { devices, expect, test, type Page } from "@playwright/test";
import path from "node:path";

test.use({ userAgent: devices["Pixel 5"].userAgent, viewport: { width: 390, height: 844 }, hasTouch: true });

const denver = "/cities/co/denver";
const nextScripts = /\/_next\/static\/.*\.js(?:\?|$)/;

async function openBeforeHydration(page: Page, url: string) {
  const gate = Promise.withResolvers<void>();
  const events: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/visits")) events.push(request.postDataJSON());
  });
  await page.route(nextScripts, async (route) => {
    await gate.promise;
    await route.continue();
  });
  const script = page.waitForRequest(nextScripts);
  await page.goto(url, { waitUntil: "commit", referer: "https://l.instagram.com/private?q=private" });
  await script;
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(events).toEqual([]);
  return { events, release: gate.resolve };
}

function storedVisit(page: Page) {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("guide-visit") ?? "null"));
}

for (const { link, destination, query, campaign } of [
  {
    link: "View Cherry Creek Grill", destination: "/spots/cherry-creek-grill",
    query: "c=ig-story-denver-1", campaign: "ig-story-denver-1",
  },
  { link: "Show map", destination: "/map", query: "c=bad%40tag&utm_campaign=SMOKE", campaign: "smoke" },
]) {
  test(`an early tap on ${link} keeps the guide attribution and counts once`, async ({ page }) => {
    await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
      path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript",
    }));
    const { events, release } = await openBeforeHydration(page, denver + "?" + query + "&name=Private#private");
    const seed = await storedVisit(page);
    const attribution = { landing: "denver", campaign, source: "instagram" };
    expect(seed).toEqual({
      ...attribution, id: expect.any(String), page: "denver", sent: [], expires: expect.any(Number),
    });
    await expect(page.getByRole("button", { name: "Denver only" })).toBeDisabled();
    const response = page.waitForResponse("**/api/visits");
    page.once("framenavigated", () => release());
    await page.getByRole("link", { name: link, exact: true }).first().tap();
    await expect(page).toHaveURL((url) => url.pathname === destination && !url.searchParams.has("c"));
    const result = await response;
    expect(result.status()).toBe(204);
    expect(await result.request().headerValue("referer")).toBeNull();
    expect(events).toEqual([{ ...attribution, id: seed.id, event: "engaged" }]);
    expect((await storedVisit(page)).sent).toEqual(["visit", "engaged"]);
  });
}

test("guide filters and sharing become usable after the single visit", async ({ page }) => {
  const { events, release } = await openBeforeHydration(page, denver + "?c=smoke");
  const city = page.getByRole("button", { name: "Denver only" });
  const multiple = page.getByRole("button", { name: "2+ ratings" });
  const share = page.getByRole("button", { name: "Share guide" });
  for (const button of [city, multiple, share]) await expect(button).toBeDisabled();
  const { id } = await storedVisit(page);
  const attribution = { id, landing: "denver", source: "instagram", campaign: "smoke" };
  release();
  for (const button of [city, multiple, share]) await expect(button).toBeEnabled();
  await expect.poll(() => events).toEqual([{ ...attribution, event: "visit" }]);
  await city.tap();
  await expect(page.locator("article h3")).toHaveText(["Cherry Creek Grill", "Mile High Pub"]);
  await multiple.press("Space");
  await expect(page.locator("article h3")).toHaveText(["Cherry Creek Grill"]);
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      share: { value: undefined },
      clipboard: { value: { writeText: async () => {} } },
    });
  });
  await share.press("Enter");
  await expect(page.getByText("Link copied")).toBeVisible();
  await expect.poll(() => events).toEqual(["visit", "engaged", "share"].map((event) => ({ ...attribution, event })));
});

test("an untagged guide waits for visibility and records one visit across hydration and reload", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("guide-visit")) return;
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  });
  const { events, release } = await openBeforeHydration(page, "/cities/ny/new-york-city");
  expect(await storedVisit(page)).toBeNull();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(events).toEqual([]);
  const { id } = await storedVisit(page);
  const expected = [{ id, landing: "nyc", campaign: "untagged", source: "instagram", event: "visit" }];
  release();
  await expect.poll(() => events).toEqual(expected);
  await page.reload();
  await expect(page.getByRole("button", { name: "Share guide" })).toBeEnabled();
  expect(events).toEqual(expected);
});

test("a guide leaves a live visit intact until hydration", async ({ page }) => {
  const response = page.waitForResponse("**/api/visits");
  await page.goto("/spots/bridge-grill?c=smoke");
  const first = (await response).request().postDataJSON();
  const previous = await storedVisit(page);
  const { events, release } = await openBeforeHydration(page, denver);
  expect(await storedVisit(page)).toEqual(previous);
  release();
  await expect.poll(() => events).toEqual([{ ...first, event: "engaged" }]);
});

test("a spot still waits for hydration before it starts a visit", async ({ page }) => {
  const { events, release } = await openBeforeHydration(page, "/spots/bridge-grill?c=smoke");
  expect(await storedVisit(page)).toBeNull();
  await expect(page.getByRole("button", { name: "Share spot" })).toBeEnabled();
  release();
  await expect.poll(() => events).toEqual([{
    id: expect.any(String), landing: "spot", campaign: "smoke", source: "instagram", event: "visit",
  }]);
});
