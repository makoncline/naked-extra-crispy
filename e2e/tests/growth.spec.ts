import { devices, expect, test, type Page } from "@playwright/test";
import { createTestSession } from "../setup/setup";
import { siteConfig } from "../../src/siteConfig";

test.use({ userAgent: devices["Pixel 5"].userAgent });

async function openHiddenRating(page: Page) {
  await page.addInitScript(() => {
    if (location.pathname.endsWith("/addWing")) {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    }
  });
  await page.goto("/spots/cherry-creek-grill/addWing", { waitUntil: "networkidle" });
}

async function showRating(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("a hidden rating counts once when shown and waits for a click to sign in", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  const events: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/visits") events.push(request.postDataJSON().event);
    if (path === "/api/auth/signin/google") events.push("signIn");
  });
  await openHiddenRating(page);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(events).toEqual([]);
  await showRating(page);
  await expect.poll(() => events).toEqual(["ratingStart"]);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  expect(events).toEqual(["ratingStart", "signIn"]);
});

test("blocked visit storage does not block Google sign-in", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get() { throw new DOMException("Storage is blocked", "SecurityError"); },
    });
  });
  await page.goto("/spots/cherry-creek-grill/addWing");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
});

test("the homepage HTML includes the Search Console verification tag", async ({ request }) => {
  const home = await request.get("/");
  expect((await home.text()).split("</head>")[0]).toContain(
    '<meta name="google-site-verification" content="xfpqBD3U29mpKqPf2a4H7tJuUzo3sHQ1JH4YEZ9X0P8"'
  );
});

test("a tagged Denver visit counts Maps and a saved rating once in the private report", async ({
  page, context, baseURL, request,
}) => {
  const campaign = "smoke-" + "w".repeat(15) + Date.now();
  const guide = "/cities/co/denver";
  const signIn = async (id: string) => context.addCookies([{
    name: "next-auth.session-token", value: await createTestSession(id), url: baseURL,
  }]);
  expect((await request.get("/growth")).status()).toBe(404);
  expect(await (await request.get("/sitemap.xml")).text()).toContain(guide);
  await context.route("https://www.google.com/maps/**", (route) => route.fulfill({ body: "Map" }));
  await page.route("https://api.cloudinary.com/v1_1/**/image/upload", (route) =>
    route.fulfill({ json: { public_id: "mock-main-image-id" } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(guide + "?c=" + campaign);
  await expect(page).toHaveTitle(/Best wings in Denver, CO, and nearby cities/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + guide);
  await expect(page.locator("article h3")).toContainText(["Cherry Creek Grill", "Mile High Pub", "Prost", "ShaWING"]);
  const counts = await page.locator("article .spot-actions a:first-child").allTextContents();
  const total = counts.reduce((sum, label) => sum + parseInt(label, 10), 0);
  await expect(page.getByText(`${counts.length} spots · ${total} ratings · Highest scores first`)).toBeVisible();
  await page.reload();
  const card = page.getByRole("article").first();
  for (let click = 0; click < 2; click++) {
    const popup = page.waitForEvent("popup");
    await card.getByRole("link", { name: /Google Maps/ }).click();
    await (await popup).close();
  }
  await card.getByRole("link", { name: "Cherry Creek Grill", exact: true }).click();
  await expect(page.getByRole("link", { name: "All Denver area wing spots" })).toHaveAttribute("href", guide);
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ body: "Google" }));
  await page.getByRole("link", { name: "Add rating" }).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  await signIn(campaign);
  await openHiddenRating(page);
  const rating = page.getByRole("button", { name: "Rate 8 out of 10" });
  await expect(rating).toBeVisible();
  const visit = await page.evaluate(() => JSON.parse(sessionStorage.getItem("guide-visit")!));
  expect(visit.sent).not.toContain("formView");
  const formView = page.waitForResponse("**/api/visits");
  await showRating(page);
  expect((await formView).request().postDataJSON()).toMatchObject({ id: visit.id, event: "formView" });
  await page.clock.setFixedTime(new Date(Date.now() + 31 * 60_000));
  await rating.click();
  const photo = page.waitForResponse("**/api/visits");
  await page.locator("input#main").setInputFiles("public/mainWing.webp");
  await page.getByRole("button", { name: "Looks Good!" }).click();
  await expect(page.locator('input[name="mainImageId"]')).toHaveValue("mock-main-image-id");
  expect((await photo).request().postDataJSON()).toMatchObject({ id: visit.id, event: "photo" });
  await page.clock.setFixedTime(new Date(Date.now() + 62 * 60_000));
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page).toHaveURL(/\/spots\/cherry-creek-grill$/);
  expect((await page.request.get("/growth")).status()).toBe(404);
  const headers = { "sec-fetch-site": "same-origin" };
  const entry = { id: crypto.randomUUID(), campaign: "bot-" + campaign, landing: "denver" };
  const bot = await request.post("/api/visits", {
    headers: { ...headers, "user-agent": "Googlebot/2.1" },
    data: { ...entry, event: "visit" },
  });
  expect(bot.status()).toBe(204);
  const fakeSave = await request.post("/api/visits", {
    headers: { ...headers, "user-agent": devices["Pixel 5"].userAgent },
    data: { ...entry, event: "saved" },
  });
  expect(fakeSave.status()).toBe(400);
  // A retry keeps the original campaign only if the smoke visit was stored.
  for (const tag of ["smoke", "retry-" + campaign]) {
    const smoke = await request.post("/api/visits", {
      headers: { ...headers, "user-agent": devices["Pixel 5"].userAgent },
      data: { ...entry, campaign: tag, event: "maps" },
    });
    expect(smoke.status()).toBe(204);
  }
  await signIn(siteConfig.adminUserIds[0]!);
  await page.goto(guide + "?c=admin-" + campaign);
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Guide activity" }).click();
  await expect(page).toHaveURL(/\/growth$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const cache = (await page.request.get("/growth")).headers()["cache-control"];
  expect(cache).toContain("private");
  expect(cache).toContain("no-store");
  await expect(page.locator("article h3").filter({ hasText: /· smoke$/ })).toHaveCount(0);
  const group = page.getByRole("article").filter({ hasText: campaign });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole("heading")).toHaveText("denver · direct · " + campaign);
  await expect(group.locator("dt")).toHaveText([
    "Visits", "Engaged", "Maps", "Shares", "Started", "Signed-in form", "Photo uploaded", "Saved",
  ]);
  await expect(group.locator("dd")).toHaveText(["1", "1", "1", "0", "1", "1", "1", "1"]);
  await expect(group).not.toContainText("%");

  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByText("How to read the counts").click();
  await expect(page.getByText(/Shares count successful/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const days of [28, 7]) {
    const link = page.getByRole("link", { name: days + " days" });
    await link.click();
    await expect(page).toHaveURL("/growth?days=" + days);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(group).toHaveCount(1);
  }
});
