import { expect, test } from "@playwright/test";
import { siteConfig } from "../../src/siteConfig";
import { createTestSession, setupDatabase } from "../setup/setup";

test.use({ javaScriptEnabled: false });

for (const [path, canonical, title, description] of [
  ["/?c=share", "/", /Buffalo wing reviews and map/, /Buffalo wings.*map.*Denver and New York City/],
  ["/cities/ny/new-york-city?c=share-guide", "/cities/ny/new-york-city",
    "Best wings in New York City (8 spots) | Naked Extra Crispy", /9 ratings for Buffalo wings at 8 spots in New York City/],
  ["/map?sortBy=name", "/map", /Buffalo wing map/, /Filter by city or score/],
  ["/ratings?sort=rating&show=20", "/ratings", /Buffalo wing reviews/, /scores out of 10/],
  ["/spots?sortBy=name", "/", /Buffalo wing spots/, /by city or state/],
  ["/wings/test-wing", "/wings/test-wing",
    /^Test Spot in Test City, TS wing review – 5\/10 \(\d{1,2}\/\d{1,2}\/\d{4}\) \| Naked Extra Crispy$/, /^Test Review$/],
] as const) {
  test(`${path} serves one page title, description and canonical URL`, async ({ page, baseURL }) => {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page.locator("head title")).toHaveCount(1);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", description);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + canonical);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", baseURL + canonical);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index,/);
  });
}

test("the homepage counts only rated spots and all their ratings", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const labels = await page.locator('article a[href$="#results"]').allTextContents();
  const counts = labels.map((label) => parseInt(label, 10)).filter(Number.isFinite);
  expect(counts.length).toBeGreaterThan(0);
  expect(counts.length).toBeLessThan(labels.length);
  const ratings = counts.reduce((total, count) => total + count, 0);
  const title = `Buffalo wing reviews and map (${counts.length} spots) | Naked Extra Crispy`;
  await expect(page).toHaveTitle(title);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).toContain(`${ratings} ratings for Buffalo wings at ${counts.length} spots`);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);
});

test("the sitemap lists rated spots and their reviews with actual update times", async ({
  page, request, baseURL,
}) => {
  const { spot, wing } = await setupDatabase();
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const entries = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    return Array.from(doc.querySelectorAll("url"), (entry) => ({
      url: entry.querySelector("loc")?.textContent,
      lastmod: entry.querySelector("lastmod")?.textContent,
    }));
  }, await response.text());
  const urls = new Map(entries.map(({ url, lastmod }) => [url, lastmod]));
  expect(urls.size).toBe(entries.length);
  for (const path of ["/", "/map", "/ratings", "/cities/co/denver", "/cities/ny/new-york-city"]) {
    expect(urls.has(baseURL + path)).toBe(true);
    expect(urls.get(baseURL + path)).toBeUndefined();
  }
  expect(urls.has(`${baseURL}/spots`)).toBe(false);
  expect(urls.has(`${baseURL}/spots/new-pub`)).toBe(false);
  expect(urls.has(`${baseURL}/spots/bridge-grill`)).toBe(true);
  expect(urls.has(`${baseURL}/wings/test-wing`)).toBe(true);
  expect(urls.get(`${baseURL}/wings/${wing.id}`)).toBe(wing.updatedAt.toISOString());
  expect(urls.get(`${baseURL}/spots/${spot.id}`)).toBe(wing.updatedAt.toISOString());
});

test("a review without a map place shows its city and exposes only the reviewer ID", async ({ page }) => {
  await page.goto("/wings/test-wing", { waitUntil: "domcontentloaded" });
  const main = page.getByRole("main");
  await expect(main.getByText("Test City, TS")).toBeVisible();
  await expect(main.getByRole("link", { name: /Google Maps|wing spots|schedule/ })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Add rating" })).toHaveAttribute("href", "/spots/test-spot/addWing");
  const props = JSON.parse(await page.locator("#__NEXT_DATA__").innerText()).props.pageProps;
  expect(props.trpcState.json.queries[0].state.data.user).toEqual({ id: "test-user-id" });
  expect(JSON.stringify(props)).not.toContain("Test User");
});

test("the rating preview uses its own photo and has no article markup", async ({ page }) => {
  await page.goto("/wings/test-wing", { waitUntil: "domcontentloaded" });
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content", /res\.cloudinary\.com\/.*w_1200,h_630.*f_jpg\/test-key$/
  );
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", "Wings at Test Spot");
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute("content", "image/jpeg");
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");
  const markup = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(markup.join("")).not.toContain('"Article"');
});

for (const path of ["/wings/missing-rating", "/spots/missing-spot"]) {
  test(`${path} returns HTTP 404`, async ({ request }) => {
    expect((await request.get(path)).status()).toBe(404);
  });
}

test("utility pages serve noindex without a homepage URL", async ({ page, context, baseURL }) => {
  for (const [path, title] of [
    ["/spots/add", "Add a wing spot"],
    ["/spots/test-spot/addWing", "Add a wing rating"],
    ["/thanks", "Thanks for the feedback"],
    ["/growth", "Guide activity"],
  ] as const) {
    if (path === "/growth") {
      await context.addCookies([{
        name: "next-auth.session-token", value: await createTestSession(siteConfig.adminUserIds[0]!), url: baseURL,
      }]);
    }
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^noindex,/);
    await expect(page.locator('link[rel="canonical"], meta[property="og:url"]')).toHaveCount(0);
  }
});
