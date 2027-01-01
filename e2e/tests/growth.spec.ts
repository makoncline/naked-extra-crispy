import { devices, expect, test, type Page } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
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
  await expect(page).toHaveTitle(/Best wings in the Denver area/);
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
  const saved = page.waitForResponse("**/api/trpc/auth.createWing**");
  await page.getByRole("button", { name: "Submit" }).click();
  const [{ result }] = await (await saved).json();
  const wingId = result.data.json.id;
  try {
    await expect(page).toHaveURL(/\/spots\/cherry-creek-grill$/);
    expect((await page.request.get("/growth")).status()).toBe(404);
  } finally {
    const deleted = await page.request.post("/api/trpc/auth.deleteWing", { data: { json: { wingId } } });
    await expect(deleted).toBeOK();
    expect((await deleted.json()).result.data.json).toEqual({ id: wingId, spotId: "cherry-creek-grill" });
  }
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
  await expect(page.getByRole("heading", { name: "smoke", exact: true })).toHaveCount(0);
  const group = page.getByRole("article").filter({ hasText: campaign });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole("heading")).toHaveText(campaign);
  await expect(group.getByText("Denver · Direct", { exact: true })).toBeVisible();
  await expect(group.locator("details")).toHaveCount(0);
  await expect(group.locator("dt")).toHaveText([
    "Visits", "Engaged", "Maps", "Shares", "Started", "Signed-in form", "Photo uploaded", "Saved",
    "Add spot opened", "New spot saved",
  ]);
  await expect(group.locator("dd")).toHaveText(["1", "1", "1", "0", "1", "1", "1", "1", "0", "0"]);
  await expect(group).not.toContainText("%");
  await expect(group).toContainText("1 of 5 engaged visits");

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
    await expect(group.getByText(/First test/)).toHaveCount(days === 7 ? 1 : 0);
  }
});

test("only admins see all-time account counts, with no private records in HTML or page data", async ({
  page, context, baseURL, request,
}) => {
  const adminToken = await createTestSession(siteConfig.adminUserIds[0]!);
  await context.addCookies([{
    name: "next-auth.session-token", value: adminToken, url: baseURL,
  }]);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/growth");
  const { buildId, props } = JSON.parse(await page.locator("#__NEXT_DATA__").innerText());
  const baseline = props.pageProps.allTimeAccounts;
  expect(baseline.googleLinked, "Use the seeded test database without extra Google accounts").toBe(0);
  const summary = page.getByRole("region", { name: /Google-linked accounts · All time/i });
  await expect(summary.getByText(/without a Google link/)).toHaveCount(baseline.unlinked ? 1 : 0);

  const db = new PrismaClient({ adapter: new PrismaLibSql({ url: "file:./test.db" }) });
  const marker = crypto.randomUUID();
  const years = summary.getByText("Estimated year of account creation", { exact: true });
  function linkedUser(year: number) {
    const prefix = "c" + Date.UTC(year, 0, 1).toString(36);
    const cuid = () => prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
    const id = cuid();
    return {
      id,
      accounts: { create: {
        id: cuid(), type: "oauth", provider: "google", providerAccountId: `google-${marker}-${id}`,
      } },
    };
  }
  const inactive = Array.from({ length: 8 }, () => linkedUser(2024));
  inactive.push({ ...linkedUser(2024), id: `unknown-${marker}` });
  const owner = linkedUser(2025);
  const linked = [...inactive, owner];
  const userIds = linked.map(user => user.id);
  const reviewer = `reviewer-${marker}`;
  const spot = `spot-${marker}`;
  try {
    await db.$transaction(inactive.map(data => db.user.create({ data })));
    await page.reload();
    await years.click();
    await expect(summary.getByText(/Unknown year for 1 of 9 accounts/)).toBeVisible();
    await expect(summary.locator("table")).toHaveCount(0);

    await db.spot.create({
      data: {
        id: spot, name: `Place ${marker}`, city: "Denver", state: "CO",
        user: { create: {
          ...owner, name: `Owner ${marker}`, email: `${marker}@example.com`,
        } },
        wings: { create: {
          id: `wing-${marker}`, review: `Review ${marker}`, rating: 7,
          user: { create: { id: reviewer } },
        } },
      },
    });
    const dataPath = `/_next/data/${buildId}/growth.json?days=28`;
    for (const path of ["/growth", dataPath]) {
      expect((await request.get(path)).status()).toBe(404);
    }
    const cookie = `next-auth.session-token=${await createTestSession(reviewer)}`;
    for (const path of ["/growth", dataPath]) {
      expect((await request.get(path, { headers: { cookie } })).status()).toBe(404);
    }
    const expected = {
      googleLinked: baseline.googleLinked + linked.length, rated: baseline.rated,
      spotOnly: baseline.spotOnly + 1, neither: baseline.neither + inactive.length,
      unlinked: baseline.unlinked + 1, unlinkedRated: baseline.unlinkedRated + 1,
    };
    const html = await page.reload();
    const data = await page.request.get(dataPath);
    for (const body of [await html!.text(), await data.text()]) {
      for (const value of [marker, ...userIds, ...linked.map(user => user.accounts.create.id)]) {
        expect(body).not.toContain(value);
      }
    }
    const { pageProps } = await data.json();
    expect(pageProps.allTimeAccounts).toEqual(expected);
    const initial = JSON.parse(await page.locator("#__NEXT_DATA__").innerText());
    expect(pageProps.accountYears).toEqual(initial.props.pageProps.accountYears);
    for (const days of [7, 28]) {
      if (days === 28) await page.getByRole("link", { name: "Last 28 days" }).click();
      await expect(page.getByRole("link", { name: `Last ${days} days` })).toHaveAttribute("aria-current", "page");
      await expect(summary.locator("dt")).toHaveText(["Total", "With ratings", "Spot only", "No spot or rating"]);
      await expect(summary.locator("dd")).toHaveText([
        expected.googleLinked, expected.rated, expected.spotOnly, expected.neither,
      ].map(String));
      await expect(summary).toContainText(
        `Accounts without a Google link · ${expected.unlinked} total · ${expected.unlinkedRated} with ratings`
      );
      await years.click();
      const table = summary.getByRole("table");
      await expect(table).toBeVisible();
      const cells = (name: RegExp) => table.getByRole("row", { name }).getByRole("cell");
      await expect(cells(/^2024 /)).toHaveText(["8", "0", "0", "8"]);
      await expect(cells(/^2025 /)).toHaveText(["1", "0", "1", "0"]);
      await expect(cells(/^Unknown /)).toHaveText(["1", "0", "0", "1"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      await years.click();
    }
    await page.getByText("How to read the counts").click();
    await expect(page.getByText(/Deleted ratings do not count/)).toBeVisible();
  } finally {
    await db.$transaction([
      db.wing.deleteMany({ where: { spotId: spot } }),
      db.spot.deleteMany({ where: { id: spot } }),
      db.account.deleteMany({ where: { userId: { in: userIds } } }),
      db.session.deleteMany({ where: { OR: [{ userId: reviewer }, { sessionToken: adminToken }] } }),
      db.user.deleteMany({ where: { id: { in: [...userIds, reviewer] } } }),
    ]);
    await db.$disconnect();
  }
});

test("admins see only aggregate untagged timing on a narrow screen", async ({ page, context, baseURL }) => {
  await context.addCookies([{
    name: "next-auth.session-token", value: await createTestSession(siteConfig.adminUserIds[0]!), url: baseURL,
  }]);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/growth");
  const { buildId, props } = JSON.parse(await page.locator("#__NEXT_DATA__").innerText());
  const baseline = props.pageProps.untaggedTiming;
  const db = new PrismaClient({ adapter: new PrismaLibSql({ url: "file:./test.db" }) });
  const createdAt = new Date(Date.now() - 2 * 86_400_000);
  const visits = ["home", "spot", "denver"].map((landing, index) => ({
    id: crypto.randomUUID(), campaign: "untagged", landing, createdAt, engaged: index === 0 ? createdAt : null,
  }));
  try {
    await db.guideVisit.createMany({ data: visits });
    const html = await page.reload();
    const data = await page.request.get(`/_next/data/${buildId}/growth.json?days=7`);
    for (const body of [await html!.text(), await data.text()]) {
      for (const value of [...visits.map(row => row.id), createdAt.toISOString(), String(createdAt.getTime())]) {
        expect(body).not.toContain(value);
      }
    }
    const timing = {
      visits: baseline.visits + 3, clusteredVisits: baseline.clusteredVisits + 3,
      clusteredUnengaged: baseline.clusteredUnengaged + 2, clusters: baseline.clusters + 1,
      largestCluster: Math.max(3, baseline.largestCluster),
    };
    expect((await data.json()).pageProps.untaggedTiming).toEqual(timing);
    const other = page.locator("section").filter({ hasText: "Shared links and untagged visits" });
    await expect(other.locator(":scope > p")).toHaveText(
      `${timing.clusteredVisits} of ${timing.visits} untagged visits started in ${timing.clusters} ` +
      `${timing.clusters === 1 ? "group" : "groups"} · ${timing.clusteredUnengaged} of those had no recorded engagement · ` +
      `Largest group had ${timing.largestCluster} visits`
    );
    await page.getByText("How to read the counts").click();
    await expect(page.getByText(/Groups show timing only/)).toBeVisible();
    await expect(page.getByText(/only views more photos or returns to Spots, Ratings or Home/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  } finally {
    await db.guideVisit.deleteMany({ where: { id: { in: visits.map(row => row.id) } } });
    await db.$disconnect();
  }
});

test("admins see rates at 30 visits per tag across landing pages and sources", async ({
  page, context, baseURL, request,
}) => {
  const campaign = "placement-" + crypto.randomUUID().slice(0, 20);
  async function visit(tag: string, event: string, source = "direct", landing = "denver") {
    const response = await request.post("/api/visits", {
      headers: { "sec-fetch-site": "same-origin", "user-agent": devices["Pixel 5"].userAgent },
      data: { id: crypto.randomUUID(), campaign: tag, event, source, landing },
    });
    expect(response.status()).toBe(204);
  }
  const nycTag = "nyc-" + crypto.randomUUID();
  await visit(nycTag, "visit", "direct", "nyc");
  for (let i = 0; i < 27; i++) await visit(campaign, i < 2 ? "engaged" : "visit", "ai", "nyc");
  await visit(campaign, "maps", "duckduckgo", "spot");
  await visit(campaign, "share", "duckduckgo", "spot");
  const otherTags = ["untagged", "share-guide", "share-spot"];
  for (const tag of otherTags) await visit(tag, "visit");

  await context.addCookies([{
    name: "next-auth.session-token", value: await createTestSession(siteConfig.adminUserIds[0]!), url: baseURL,
  }]);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/growth");
  const nyc = page.getByRole("article").filter({ hasText: nycTag });
  await expect(nyc.getByText("NYC · Direct", { exact: true })).toBeVisible();
  const placement = page.getByRole("article").filter({ hasText: campaign });
  await expect(placement).toHaveCount(1);
  await expect(placement.locator(":scope > dl dd")).toHaveText(["29", "4", "1", "1", "0", "0", "0", "0", "0", "0"]);
  await expect(placement).toContainText("4 of 5 engaged visits");
  await expect(placement).not.toContainText("%");
  const sources = placement.locator("details");
  await expect(sources.getByText("NYC · AI", { exact: true })).toBeHidden();
  await sources.locator("summary").click();
  await expect(sources.getByText("NYC · AI", { exact: true })).toBeVisible();
  await expect(sources.getByText("Spot · DuckDuckGo", { exact: true })).toBeVisible();
  await expect(sources.locator("dd")).toHaveText([
    "27", "2", "0", "0", "0", "0", "0", "0", "0", "0",
    "2", "2", "1", "1", "0", "0", "0", "0", "0", "0",
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const other = page.locator("section").filter({ hasText: "Shared links and untagged visits" });
  for (const tag of otherTags) {
    await expect(other.getByRole("heading", { name: tag, exact: true })).toBeVisible();
  }
  await expect(other).not.toContainText("First test");

  await visit(campaign, "maps", "ai", "nyc");
  await page.reload();
  await expect(placement.locator(":scope > dl dd")).toHaveText(["30", "5", "2", "1", "0", "0", "0", "0", "0", "0"]);
  await expect(placement).toContainText("Goal of 5 engaged visits met");
  await expect(placement.getByText(/%/)).toHaveText(["17% engaged · 7% clicked Maps"]);
  await expect(sources).not.toContainText("%");
  await page.getByRole("link", { name: "Last 28 days" }).click();
  await expect(page).toHaveURL("/growth?days=28");
  await expect(placement).not.toContainText("First test");
  await expect(placement).toContainText("17% engaged · 7% clicked Maps");

  await visit(campaign, "spotStart", "direct", "addSpot");
  await page.reload();
  const restaurants = page.getByRole("region", { name: /^Restaurants$/i });
  const { totals } = JSON.parse(await page.locator("#__NEXT_DATA__").innerText()).props.pageProps;
  expect(totals.spotStart).toBeGreaterThan(0);
  await expect(restaurants.locator("dt")).toHaveText(["Add spot opened", "New spot saved"]);
  await expect(restaurants.locator("dd")).toHaveText([String(totals.spotStart), String(totals.spotSaved)]);
  await expect(placement.locator(":scope > dl dd")).toHaveText(["31", "5", "2", "1", "0", "0", "0", "0", "1", "0"]);
  await sources.locator("summary").click();
  const addSpot = sources.locator(":scope > div").filter({ hasText: "Add a spot · Direct" });
  await expect(addSpot).toBeVisible();
  await expect(addSpot.locator("dd")).toHaveText(["1", "0", "0", "0", "0", "0", "0", "0", "1", "0"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
