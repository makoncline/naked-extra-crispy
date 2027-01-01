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

for (const { entry, landing, link, destination, query = "c=SMOKE", campaign = "smoke", event = "engaged" } of [
  {
    entry: denver, landing: "denver", link: "View Cherry Creek Grill", destination: "/spots/cherry-creek-grill",
    query: "c=ig-story-denver-1", campaign: "ig-story-denver-1",
  },
  {
    entry: denver, landing: "denver", link: "Show map", destination: "/map",
    query: "c=bad%40tag&utm_campaign=SMOKE",
  },
  { entry: "/", landing: "home", link: "Denver wing guide", destination: denver },
  { entry: "/spots", landing: "spots", link: "Add a spot", destination: "/spots/add", event: "spotStart" },
  { entry: "/ratings", landing: "ratings", link: "View rating permalink", destination: /^\/wings\/[^/]+$/ },
  {
    entry: "/spots/bridge-grill", landing: "spot", link: "Add rating",
    destination: "/spots/bridge-grill/addWing", event: "ratingStart",
  },
  { entry: "/wings/test-wing", landing: "wing", link: "View spot", destination: "/spots/test-spot" },
]) {
  test(`an early tap on ${link} keeps the ${landing} attribution and counts once`, async ({ page }) => {
    await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
      path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript",
    }));
    const { events, release } = await openBeforeHydration(page, entry + "?" + query + "&name=Private#private");
    const seed = await storedVisit(page);
    const attribution = { landing, campaign, source: "instagram" };
    expect(seed).toEqual({
      ...attribution, id: expect.any(String), page: landing, sent: [], expires: expect.any(Number),
    });
    if (entry === denver) await expect(page.getByRole("button", { name: "Denver only" })).toBeDisabled();
    const response = page.waitForResponse("**/api/visits");
    page.once("framenavigated", () => release());
    await page.getByRole("link", { name: link, exact: true }).first().tap();
    await expect(page).toHaveURL((url) => typeof destination === "string"
      ? url.pathname === destination : destination.test(url.pathname));
    const { searchParams } = new URL(page.url());
    expect(searchParams.has("c") || searchParams.has("utm_campaign")).toBe(false);
    const result = await response;
    expect(result.status()).toBe(204);
    expect(await result.request().headerValue("referer")).toBeNull();
    expect(events).toEqual([{ ...attribution, id: seed.id, event }]);
    const sent = event === "engaged" ? ["visit", "engaged"] : ["visit", event, "engaged"];
    expect((await storedVisit(page)).sent).toEqual(sent);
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

test("an incomplete visit cannot hide the original campaign on an early tap", async ({ page }) => {
  await page.addInitScript(() => {
    if (location.pathname === "/") {
      sessionStorage.setItem("guide-visit", JSON.stringify({ campaign: "smoke", expires: Date.now() + 60_000 }));
    }
  });
  const { events, release } = await openBeforeHydration(page, "/?c=smoke");
  const seed = await storedVisit(page);
  expect(seed).toMatchObject({ id: expect.any(String), landing: "home", source: "instagram", sent: [] });
  page.once("framenavigated", () => release());
  await page.getByRole("link", { name: "Denver wing guide" }).first().tap();
  await expect.poll(() => events).toEqual([{
    id: seed.id, landing: "home", campaign: "smoke", source: "instagram", event: "engaged",
  }]);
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

test("a spot reuses its seed through hydration and client navigation to a review", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const { events, release } = await openBeforeHydration(page, "/spots/bridge-grill?c=smoke");
  const { id } = await storedVisit(page);
  const entry = { id, landing: "spot", campaign: "smoke", source: "instagram" };
  await expect(page.getByRole("button", { name: "Share spot" })).toBeEnabled();
  release();
  await expect.poll(() => events).toEqual([{ ...entry, event: "visit" }]);
  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) documents.push(request.url());
  });
  await page.getByRole("link", { name: "View rating permalink" }).tap();
  await expect(page.getByRole("link", { name: "View spot", exact: true })).toBeVisible();
  await expect.poll(() => events).toEqual([{ ...entry, event: "visit" }, { ...entry, event: "engaged" }]);
  await expect(page.locator("#__next script:not([type])")).toHaveCount(0);
  expect(documents).toEqual([]);
  expect(errors).toEqual([]);
});

test("blocked storage leaves the spot usable without sending a visit", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get() { throw new DOMException("Storage is blocked", "SecurityError"); },
    });
  });
  const { events, release } = await openBeforeHydration(page, "/spots/bridge-grill?c=smoke");
  release();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.getByRole("link", { name: "Add rating" }).tap();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(events).toEqual([]);
  expect(errors).toEqual([]);
});

test("unlisted spots, missing details and contribution forms omit the visit seed", async ({ request }) => {
  for (const [route, status] of [
    ["/spots/clef07mg20001lf08o9q69f34", 200], ["/spots/missing-spot", 404], ["/wings/missing-rating", 404],
    ["/spots/add", 200], ["/spots/bridge-grill/addWing", 200],
  ] as const) {
    const response = await request.get(route + "?c=ignored");
    expect(response.status()).toBe(status);
    expect(await response.text()).not.toContain("guide-visit");
  }
});
