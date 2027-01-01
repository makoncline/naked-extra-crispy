import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { cleanupTestUsers, createTestSession } from "../setup/setup";

const mapsScript = "https://maps.googleapis.com/maps/api/js**";
let userId: string;

test.beforeEach(async ({ context, baseURL }) => {
  userId = randomUUID();
  await context.addCookies([{
    name: "next-auth.session-token", value: await createTestSession(userId), url: baseURL,
  }]);
});

test.afterEach(async ({ page }) => {
  await cleanupTestUsers(userId);
  expect(await page.pageErrors()).toEqual([]);
});

async function openForm(page: Page) {
  let saves = 0;
  page.on("request", request => {
    if (request.url().includes("/api/trpc/auth.createSpot")) saves++;
  });
  await page.route(mapsScript, route => route.fulfill({
    path: path.join(__dirname, "../setup/places.js"), contentType: "application/javascript",
  }));
  await page.goto("/spots/add");
  const input = page.getByRole("combobox");
  const submit = page.locator('form button[type="submit"]');
  async function choose(name: string) {
    await input.fill(name);
    await expect(submit).toBeDisabled();
    await page.getByRole("option", { name: `${name} Wings` }).click();
    if (name === "Slow") await page.waitForFunction("typeof window.releaseSlow === 'function'");
  }
  return { input, submit, choose, saves: () => saves };
}

test("spot search ignores cached cities and requests US establishments", async ({ page }) => {
  const { input } = await openForm(page);
  await page.evaluate(() => {
    const city = {
      place_id: "city", description: "Alpha, IL",
      structured_formatting: { main_text: "Alpha", secondary_text: "IL" },
    };
    sessionStorage.setItem("upa", JSON.stringify({
      Alpha: { data: [city], maxAge: Date.now() + 60_000 },
    }));
  });
  await input.fill("Alpha");
  await expect(page.getByRole("option")).toContainText("Alpha Wings");
  expect(await page.evaluate("window.lastPredictionRequest")).toMatchObject({
    input: "Alpha", types: ["establishment"], componentRestrictions: { country: "us" },
  });
});

test("only the last selected spot is saved when the first lookup finishes late", async ({ page }) => {
  const { input, submit, choose, saves } = await openForm(page);
  await choose("Slow");
  await expect(submit).toBeDisabled();
  await input.fill("Beta");
  await expect(page.getByRole("option", { name: "Beta Wings" })).toBeVisible();
  await input.press("ArrowDown");
  await input.press("Enter");
  const address = page.getByText("123 Beta St, Denver, CO");
  await expect(address).toBeVisible();
  await expect(submit).toBeEnabled();
  await page.evaluate("window.releaseSlow()");
  await expect(address).toBeVisible();
  expect(saves()).toBe(0);
  await submit.click();
  await expect(page).toHaveURL(/\/spots\/(?!add$)[^/]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Beta Wings");
  await expect(address).toBeVisible();
  expect(saves()).toBe(1);
});

for (const text of ["Changed", ""]) {
  test(`${text ? "editing" : "clearing"} the search cancels a pending selection`, async ({ page }) => {
    const { input, submit, choose, saves } = await openForm(page);
    await choose("Slow");
    await input.fill(text);
    await expect(submit).toBeDisabled();
    await page.evaluate("window.releaseSlow()");
    await expect(input).toHaveValue(text);
    await expect(submit).toBeDisabled();
    await expect(page.getByText("123 Slow St, Denver, CO")).toBeHidden();
    expect(saves()).toBe(0);
  });
}

for (const place of ["Rejected", "Incomplete"]) {
  test(`${place} lookup invalidates the previous spot and allows a retry`, async ({ page }) => {
    const { submit, choose, saves } = await openForm(page);
    const alert = page.getByRole("main").getByRole("alert");
    await choose("Alpha");
    await expect(submit).toBeEnabled();
    await choose(place);
    await expect(alert).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(page.getByText("123 Alpha St, Denver, CO")).toBeHidden();
    await choose(place);
    await expect(page.getByText(`123 ${place} St, Denver, CO`)).toBeVisible();
    await expect(alert).toBeHidden();
    await expect(submit).toBeEnabled();
    expect(saves()).toBe(0);
  });
}

test("a failed Google script leaves a route back to spots", async ({ page }) => {
  await page.route(mapsScript, route => route.abort());
  await page.goto("/spots/add");
  const main = page.getByRole("main");
  await expect(main.getByRole("alert")).toBeVisible();
  await main.locator('a[href="/spots"]').click();
  await expect(page).toHaveURL("/spots");
});
