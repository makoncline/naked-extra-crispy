import { devices, expect, test, type Page } from "@playwright/test";

test.use({ userAgent: devices["Pixel 5"].userAgent, viewport: { width: 390, height: 844 } });

const guide = "/cities/co/denver";
const spot = "/spots/bridge-grill";

async function openPage(page: Page, path: string, mode: "native" | "cancel" | "clipboard" | "blocked") {
  const visit = page.waitForResponse("**/api/visits");
  await page.goto(path + "?c=original&nickname=private&id=42#private");
  expect((await visit).status()).toBe(204);

  const platform = await page.evaluateHandle((mode) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const shared: ShareData[] = [];
    const copied: string[] = [];
    async function share(data: ShareData) {
      shared.push(data);
      if (mode === "cancel") throw new DOMException("Cancelled", "AbortError");
      await promise;
    }
    async function writeText(url: string) {
      copied.push(url);
      if (mode === "blocked") throw new DOMException("Blocked", "NotAllowedError");
      await promise;
    }
    Object.defineProperties(navigator, {
      share: { value: mode === "clipboard" ? undefined : share },
      canShare: { value: () => mode !== "blocked" },
      clipboard: { value: { writeText } },
    });
    return { calls: { shared, copied }, resolve };
  }, mode);

  const events: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/visits")) events.push(request.postDataJSON().event);
  });
  return {
    calls: await platform.getProperty("calls"),
    finish: () => platform.evaluate(({ resolve }) => resolve()),
    events,
  };
}

test("native sharing sends only the rated spot title and tagged link", async ({ page, baseURL }) => {
  const { calls, events, finish } = await openPage(page, spot, "native");
  const share = page.waitForResponse("**/api/visits");
  const button = page.getByRole("button", { name: "Share spot" });
  await button.click();
  await expect(button).toBeDisabled();
  await button.evaluate((element: HTMLButtonElement) => element.click());
  expect(events).toEqual([]);
  await finish();
  await expect(button).toBeEnabled();
  const response = await share;
  expect(response.status()).toBe(204);
  expect(response.request().postDataJSON()).toMatchObject({ campaign: "original", event: "share" });
  expect(await calls.jsonValue()).toEqual({
    shared: [{ title: "Wings at Bridge Grill in Brooklyn, NY · 9/10", url: baseURL + spot + "?c=share-spot" }],
    copied: [],
  });
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + spot);
});

test("cancelling native guide sharing is quiet and never copies or counts", async ({ page, baseURL }) => {
  const { calls, events } = await openPage(page, guide, "cancel");
  await page.getByRole("button", { name: "Share guide" }).click();
  expect(await calls.jsonValue()).toEqual({
    shared: [{ title: "Best wings in Denver, CO, and nearby cities", url: baseURL + guide + "?c=share-guide" }],
    copied: [],
  });
  await expect(page.getByText("Link copied")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Copy this link" })).toHaveCount(0);
  expect(events).toEqual([]);
});

test("without native sharing the guide copies a clean link and announces success", async ({ page, baseURL }) => {
  const { calls, events, finish } = await openPage(page, guide, "clipboard");
  const button = page.getByRole("button", { name: "Share guide" });
  await page.evaluate(async () => { await document.fonts.ready; });
  const map = page.getByRole("link", { name: "Show map" });
  expect((await button.boundingBox())!.y).toBeCloseTo((await map.boundingBox())!.y, 0);
  await button.click();
  await expect(page.getByText("Link copied")).toHaveCount(0);
  expect(events).toEqual([]);
  await finish();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  expect(await calls.jsonValue()).toEqual({ shared: [], copied: [baseURL + guide + "?c=share-guide"] });
  await expect.poll(() => events).toEqual(["share"]);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + guide);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const action of [map, button]) await expect(action).toBeInViewport({ ratio: 1 });
});

test("unsupported sharing and a blocked clipboard leave a selectable spot link", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const { calls, events } = await openPage(page, spot, "blocked");
  await page.getByRole("button", { name: "Share spot" }).click();
  const url = baseURL + spot + "?c=share-spot";
  const input = page.getByRole("textbox", { name: "Copy this link" });
  await expect(input).toHaveValue(url);
  await expect(input).toBeFocused();
  expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, url.length]);
  expect(await calls.jsonValue()).toEqual({ shared: [], copied: [url] });
  await expect(page.getByText("Link copied")).toHaveCount(0);
  expect(events).toEqual([]);
});
