import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { RouterInputs } from "../../src/utils/trpc";
import { cleanupTestUsers, createTestSession } from "../setup/setup";

test.use({ javaScriptEnabled: false });

test("public pages update when the owner adds a spot, posts its first rating and deletes the rating", async ({
  page, request, baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  await page.route(url => url.origin !== origin, route => route.abort());

  const userId = randomUUID();
  const cookie = `next-auth.session-token=${await createTestSession(userId)}`;
  const guide = "/cities/co/denver";
  const name = "Edgewater Taproom";
  const review = `Crisp skin and a smoky finish. ${randomUUID()}`;
  const robots = page.locator('meta[name="robots"]');

  async function mutate<K extends "createSpot" | "createWing" | "deleteWing">(
    action: K, json: RouterInputs["auth"][K]
  ): Promise<string> {
    const response = await request.post(`/api/trpc/auth.${action}`, {
      headers: { cookie }, data: { json },
    });
    await expect(response).toBeOK();
    return (await response.json()).result.data.json.id;
  }

  async function visit(path: string) {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status(), path).toBe(200);
    return response!.text();
  }

  try {
    await visit("/");
    await visit("/map");
    await visit("/spots");
    const { buildId } = JSON.parse(await page.locator("#__NEXT_DATA__").innerText());
    const dataPath = (path: string) => `/_next/data/${buildId}${path}.json`;
    async function pageData(path: string) {
      const data = await request.get(dataPath(path));
      await expect(data).toBeOK();
      return (await data.json()).pageProps;
    }

    const spotId = await mutate("createSpot", {
      name, city: "Edgewater", state: "CO", placeId: randomUUID(),
      lat: 39.753, lng: -105.055, address: "2400 Sheridan Blvd, Edgewater, CO 80214, USA",
    });
    const spot = `/spots/${spotId}`;
    const card = page.locator(`article#${spotId}`);
    async function checkLists(rated: boolean) {
      for (const path of ["/", "/spots"]) {
        await visit(path);
        await expect(card.getByRole("link", { name, exact: true })).toHaveAttribute("href", spot);
        await expect(card).toContainText(rated ? "1 rating" : "No ratings");
        if (rated) await expect(card.locator(".rating")).toHaveText("9/10");
        else await expect(card.locator(".rating")).toHaveCount(0);
      }
      const map = await pageData("/map");
      expect(map.trpcState.json.queries[0].state.data).toContainEqual(expect.objectContaining({
        id: spotId, name, numWings: rated ? 1 : 0, rating: rated ? 9 : 0,
      }));
    }

    await checkLists(false);
    await visit(spot);
    await expect(robots).toHaveAttribute("content", "noindex,follow");
    await visit(guide);
    await expect(card).toHaveCount(0);
    await visit("/ratings");

    const wingId = await mutate("createWing", {
      spotId, review, rating: 9, mainImageId: randomUUID(), drumImageId: null, flatImageId: null,
    });
    const permalink = `/wings/${wingId}`;
    const paths = [spot, guide, "/ratings"];
    try {
      await checkLists(true);
      for (const path of paths) {
        await visit(path);
        if (path === spot) {
          await expect(robots).toHaveAttribute("content", "index,follow");
          await expect(page).toHaveTitle(`Wings at ${name} in Edgewater, CO | 9/10`);
        }
        const article = path === guide ? card : page.locator(`article#${wingId}`);
        await expect(article).toContainText(review);
        await expect(article.locator(".rating")).toHaveText("9/10");
        await expect(article.locator(`a[href="${permalink}"]`)).toHaveCount(1);
        expect(JSON.stringify(await pageData(path)), path).toContain(review);
      }
      await visit(permalink);
      await expect(page.getByRole("article")).toContainText(review);
      expect(JSON.stringify(await pageData(permalink))).toContain(review);
    } finally {
      await mutate("deleteWing", { wingId });
    }

    const deletedPage = await request.get(permalink);
    expect(deletedPage.status()).toBe(404);
    const deletedHtml = await deletedPage.text();
    expect(deletedHtml).not.toContain(review);
    expect(deletedHtml).not.toContain(wingId);
    const deletedData = await request.get(dataPath(permalink));
    expect(deletedData.status()).toBe(404);
    expect(await deletedData.json()).toEqual({ notFound: true });
    await checkLists(false);
    for (const path of paths) {
      const html = await visit(path);
      if (path === spot) await expect(robots).toHaveAttribute("content", "noindex,follow");
      if (path === guide) await expect(card).toHaveCount(0);
      for (const content of [html, JSON.stringify(await pageData(path))]) {
        expect(content, path).not.toContain(review);
        expect(content, path).not.toContain(wingId);
      }
    }
  } finally {
    await cleanupTestUsers(userId);
  }
});
