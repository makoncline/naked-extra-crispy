import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";

async function staticRatings(page: Page) {
  const props = JSON.parse(await page.locator("#__NEXT_DATA__").innerText()).props.pageProps;
  return props.trpcState.json.queries[0].state;
}

test.describe("static ratings page", () => {
  test.use({ javaScriptEnabled: false });

  test("serves ten newest cards and a total without full review records", async ({ page }) => {
    await page.goto("/ratings", { waitUntil: "domcontentloaded" });
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(10);
    await expect(cards.first().getByRole("img").first()).toHaveAttribute("loading", "eager");
    await expect(cards.nth(1).getByRole("img").first()).toHaveAttribute("loading", "lazy");

    const [ratings] = (await staticRatings(page)).data.pages;
    expect(ratings.wings).toHaveLength(10);
    expect(ratings.total).toBeGreaterThan(10);
    await expect(page.getByText(`${ratings.total} ratings`, { exact: true })).toBeVisible();
    for (const wing of ratings.wings) {
      expect(wing).not.toHaveProperty("user");
      if (wing.spot.place) expect(Object.keys(wing.spot.place).sort()).toEqual(["id", "name"]);
    }
    const dates = ratings.wings.map((wing: { createdAt: string }) => wing.createdAt);
    expect(dates).toEqual([...dates].sort().reverse());
    const photo = page.locator("#test-wing").getByAltText("Wings at Test Spot, photo 1");
    await expect(photo).toHaveAttribute("src", /test-key$/);
    await expect(page.locator("#test-wing h2 a")).toHaveAttribute("href", "/spots/test-spot");
    await expect(page.locator("#test-wing").getByRole("link", { name: "View rating permalink" }))
      .toHaveAttribute("href", "/wings/test-wing");
  });
});

test("keyboard sorting and pagination preserve ties and reload the same ratings", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/public\.get(AllWings|Ratings)/.test(request.url())) requests.push(request.url());
  });
  await page.goto("/ratings?c=ratings-test");
  const cards = page.getByRole("article");
  const ids = () => cards.evaluateAll((elements) => elements.map((item) => item.id));
  const sort = page.getByRole("combobox", { name: "Sort by" });
  await expect(sort).toHaveText("Newest");
  await expect(cards).toHaveCount(10);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  const { dataUpdatedAt } = await staticRatings(page);
  if (Date.now() - dataUpdatedAt < 5 * 60 * 1000) expect(requests).toEqual([]);
  await sort.press("Enter");
  await page.getByRole("option", { name: "Top rated" }).press("Enter");
  await expect(page).toHaveURL(/sort=rating/);
  await expect(cards.first().locator(".rating")).toHaveText("10/10");
  const firstTen = await ids();
  const total = parseInt(await page.locator("#results strong").first().innerText(), 10);
  const count = Math.min(total, 20);
  await page.getByRole("button", { name: "Show more ratings" }).press("Enter");
  await expect(page).toHaveURL(/show=20/);
  await expect(cards).toHaveCount(count);
  const expanded = await ids();
  expect(expanded.slice(0, 10)).toEqual(firstTen);
  expect(new Set(expanded).size).toBe(count);
  const scores = (await cards.locator(".rating").allTextContents()).map((score) => parseInt(score, 10));
  expect(scores).toEqual([...scores].sort((a, b) => b - a));

  await page.getByRole("button", { name: "Reverse sort order" }).press("Enter");
  await expect(page).toHaveURL(/reverse=1/);
  await expect(sort).toHaveText("Lowest rated");
  await expect(cards.first().locator(".rating")).toHaveText("4/10");
  await expect(cards).toHaveCount(count);
  const lowest = await ids();
  await page.reload();
  await expect.poll(ids).toEqual(lowest);
  await page.getByRole("button", { name: "Reset sort order" }).press("Enter");
  await expect(page).toHaveURL("/ratings?c=ratings-test");
  await expect(sort).toHaveText("Newest");
  await expect(cards).toHaveCount(10);
  expect(requests.some((url) => url.includes("public.getAllWings"))).toBe(false);
});

test("an expanded oldest-first link reaches the last rating without duplicates", async ({
  page, request,
}) => {
  const response = await request.get("/api/trpc/public.getAllWings");
  expect(response.ok()).toBe(true);
  const ratings: { id: string }[] = (await response.json()).result.data.json;
  const expected = ratings.map(({ id }) => id);
  await page.goto("/ratings?reverse=true&show=250");
  await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveText("Oldest");
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(expected.length);
  await expect(page.getByText(`${expected.length} ratings`, { exact: true })).toBeVisible();
  const ids = await cards.evaluateAll((elements) => elements.map((item) => item.id));
  expect([...ids].sort()).toEqual(expected.sort());
  await expect(page.getByRole("button", { name: "Show more ratings" })).toHaveCount(0);
  await page.reload();
  await expect(cards).toHaveCount(ids.length);
  expect(await cards.evaluateAll((elements) => elements.map((item) => item.id))).toEqual(ids);
});

test.describe("ratings changed after static generation", () => {
  const db = new PrismaClient({ adapter: new PrismaLibSql({ url: "file:./test.db" }) });
  const author = { userId: "test-user-id", spotId: "test-spot" };

  test.afterAll(async () => {
    await db.$disconnect();
  });

  test("Show more recovers when the last visible rating was deleted", async ({ page }) => {
    const prefix = `boundary-${randomUUID()}-`;
    const ids = Array.from({ length: 11 }, (_, i) => prefix + String(i).padStart(2, "0"));
    try {
      await db.wing.createMany({
        data: ids.map((id) => ({ ...author, id, rating: 1, review: "Tied score" })),
      });
      await page.goto("/ratings?sort=rating&reverse=1");
      const cardIds = () => page.getByRole("article").evaluateAll((cards) => cards.map((c) => c.id));
      await expect.poll(cardIds).toEqual(ids.slice(0, 10));
      await db.wing.delete({ where: { id: ids[9]! } });

      const remaining = await db.wing.findMany({
        orderBy: [{ rating: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const expected = remaining.map(({ id }) => id);
      const more = page.getByRole("button", { name: "Show more ratings" });
      for (let shown = 10; shown < expected.length; shown += 10) {
        await more.click();
        await expect.poll(cardIds).toEqual(expected.slice(0, shown + 10));
      }
      await expect(page.getByText(`${expected.length} ratings`, { exact: true })).toBeVisible();
      await expect(more).toHaveCount(0);
    } finally {
      await db.wing.deleteMany({ where: { id: { in: ids } } });
    }
  });

  test("a signed-in visitor sees edits on first navigation and after reload", async ({
    page, context, baseURL,
  }) => {
    const id = `fresh-${randomUUID()}`;
    const sessionToken = randomUUID();
    try {
      await db.session.create({
        data: { userId: author.userId, sessionToken, expires: new Date(Date.now() + 3600_000) },
      });
      await context.addCookies([{ name: "next-auth.session-token", value: sessionToken, url: baseURL }]);
      await page.goto("/spots/test-spot");
      await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
      await db.wing.create({ data: { ...author, id, rating: 8, review: "Just added" } });
      const refresh = () => page.waitForResponse((response) =>
        response.url().includes("public.getRatings") && response.ok()
      );
      await Promise.all([
        refresh(),
        page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ratings" }).click(),
      ]);
      await expect(page.locator(`#${id}`)).toBeVisible();

      await db.wing.delete({ where: { id } });
      await Promise.all([refresh(), page.reload()]);
      await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
      await expect(page.locator(`#${id}`)).toHaveCount(0);
    } finally {
      await db.wing.deleteMany({ where: { id } });
      await db.session.deleteMany({ where: { sessionToken } });
    }
  });
});
