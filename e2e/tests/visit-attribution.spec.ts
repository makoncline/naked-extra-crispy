import { devices, expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const userAgent = devices["Pixel 5"].userAgent;
test.use({ userAgent });

async function stubMap(page: Page) {
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
    path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript",
  }));
}

function storedRow(id: string) {
  const db = new DatabaseSync("test.db", { readOnly: true });
  try {
    return db.prepare("SELECT * FROM GuideVisit WHERE id = ?").get(id);
  } finally {
    db.close();
  }
}

test("only coarse landings, source buckets and safe campaign tags leave the page", async ({ page }) => {
  await stubMap(page);
  const cases = [
    ["/", "home", "www.google.co.uk", "google"],
    ["/spots", "spots", "bing.com", "bing"],
    ["/ratings", "ratings", "www.duckduckgo.com", "duckduckgo"],
    ["/spots/test-spot", "spot", "l.instagram.com", "instagram"],
    ["/cities/co/denver", "denver", "old.reddit.com", "reddit"],
    ["/cities/ny/new-york-city", "nyc", "t.co", "social"],
    ["/wings/test-wing", "wing", "gemini.google.com", "ai"],
    ["/map", "map", "google.com.example.org", "referral"],
    ["/", "home", "notreddit.com", "referral"],
    ["/", "home", "accounts.google.com", "direct"],
    ["/", "home", "", "direct"],
  ] as const;
  for (const [index, [route, landing, host, source]] of cases.entries()) {
    const response = page.waitForResponse("**/api/visits");
    const tag = index === 0 ? "c=SMOKE" : "c=bad%40tag&UTM_SOURCE=ignored";
    const url = route + "?" + tag + "&utm_campaign=Link_" + index + "&lat=39.71&name=Private";
    await page.goto(url, {
      referer: host ? "https://" + host + "/private?q=private" : undefined,
      waitUntil: "domcontentloaded",
    });
    const result = await response;
    expect(result.status()).toBe(204);
    const request = result.request();
    expect(await request.headerValue("referer")).toBeNull();
    expect(request.postDataJSON()).toEqual({
      id: expect.any(String), event: "visit", landing, source,
      campaign: index === 0 ? "smoke" : "link_" + index,
    });
  }
});

test("a visible visit counts navigation once, ignoring reloads and search changes", async ({ page }) => {
  const events: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/visits")) events.push(request.postDataJSON().event);
  });
  await page.addInitScript(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  });
  const show = async () => page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.goto("/?c=Home-Choice", { referer: "https://chatgpt.com/" });
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("guide-visit"))).toBeNull();
  const initial = page.waitForResponse("**/api/visits");
  await show();
  const data = (await initial).request().postDataJSON();
  expect(data).toMatchObject({ event: "visit", source: "ai", landing: "home", campaign: "home-choice" });
  await page.reload();
  await show();
  await page.getByRole("combobox", { name: "Name" }).fill("Hudson");
  await expect(page).toHaveURL(/filters=/);
  await page.keyboard.press("Escape");
  expect(events).toEqual(["visit"]);
  const engagement = page.waitForResponse("**/api/visits");
  await page.getByRole("navigation", { name: "Wing guides" })
    .getByRole("link", { name: "Denver wing guide" }).click();
  const result = await engagement;
  expect(result.status()).toBe(204);
  expect(result.request().postDataJSON()).toEqual({ ...data, event: "engaged" });
  await page.getByRole("link", { name: "Cherry Creek Grill", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cherry Creek Grill");
  expect(events).toEqual(["visit", "engaged"]);
  expect(storedRow(data.id)).toMatchObject({ engaged: expect.anything(), share: null, maps: null });
});

test("utility and missing pages cannot start visits or pass on tags", async ({ page }) => {
  for (const route of ["/growth", "/thanks", "/cities/co/missing", "/spots/missing-spot", "/wings/missing-rating"]) {
    await page.goto(route + "?c=ignored");
    expect(await page.evaluate(() => sessionStorage.getItem("guide-visit"))).toBeNull();
  }
  const response = page.waitForResponse("**/api/visits");
  await page.goto("/?utm_campaign=someone%40example.org");
  expect((await response).request().postDataJSON()).toMatchObject({ landing: "home", campaign: "untagged" });
});

test("a legacy visit stays anonymous when the visitor opens the inline map", async ({ page }) => {
  await stubMap(page);
  const legacy = { id: crypto.randomUUID(), landing: "other", campaign: "legacy" };
  await page.addInitScript((visit) => {
    sessionStorage.setItem("guide-visit", JSON.stringify({ ...visit, sent: ["visit"], expires: Date.now() + 60_000 }));
  }, legacy);
  const response = page.waitForResponse("**/api/visits");
  await page.goto("/spots", { referer: "https://www.google.com/" });
  await page.getByRole("button", { name: "Show map" }).click();
  expect((await response).request().postDataJSON()).toEqual({ ...legacy, event: "engaged", source: "unknown" });
});

test("opening Add a spot counts as engagement only after another landing", async ({ page }) => {
  const direct = page.waitForResponse("**/api/visits");
  await page.goto("/spots/add?c=direct-add");
  const entry = (await direct).request().postDataJSON();
  expect(storedRow(entry.id)).toMatchObject({ landing: "addSpot", spotStart: expect.anything(), engaged: null });

  const directory = page.waitForResponse("**/api/visits");
  await page.goto("/spots?c=from-directory");
  const visit = (await directory).request().postDataJSON();
  const started = page.waitForResponse("**/api/visits");
  await page.getByRole("link", { name: "Add a spot", exact: true }).click();
  expect((await started).request().postDataJSON()).toMatchObject({ event: "spotStart", id: visit.id });
  expect(storedRow(visit.id)).toMatchObject({ landing: "spots", engaged: expect.anything(), ratingStart: null });
});

test("the API rejects untrusted events and keeps the first attribution when an action arrives first", async ({ request }) => {
  const entry = { id: crypto.randomUUID(), landing: "nyc", campaign: "quick", source: "reddit", event: "share" };
  const post = (data: object, site = "same-origin") => request.post("/api/visits", {
    headers: { "sec-fetch-site": site, "user-agent": userAgent }, data: { ...entry, ...data },
  });
  expect((await post({}, "cross-site")).status()).toBe(403);
  for (const event of ["formView", "photo"]) expect((await post({ event })).status()).toBe(403);
  for (const invalid of [{ event: "saved" }, { source: "google.com" }, { landing: "/spots/a" }, { referrer: "private" }]) {
    expect((await post(invalid)).status()).toBe(400);
  }
  expect(storedRow(entry.id)).toBeUndefined();
  expect((await post({})).status()).toBe(204);
  const first = storedRow(entry.id);
  expect(first).toMatchObject({ share: expect.anything(), engaged: expect.anything(), maps: null, saved: null });
  for (const event of ["visit", "share", "maps"]) {
    expect((await post({ event, campaign: "changed", source: "google", landing: "home" })).status()).toBe(204);
  }
  expect(storedRow(entry.id)).toEqual({ ...first, maps: expect.anything() });
});
