import { devices, expect, test, type Page } from "@playwright/test";

test.use({ userAgent: devices["Pixel 5"].userAgent, viewport: { width: 390, height: 844 } });

const antonFile = /^\/_next\/static\/media\/anton-latin-400-normal\.[\w-]+\.woff2$/;

async function guidePositions(page: Page) {
  const map = page.getByRole("link", { name: "Show map" });
  const share = page.getByRole("button", { name: "Share guide" });
  const first = page.getByRole("article").first();
  for (const action of [map, share]) await expect(action).toBeInViewport({ ratio: 1 });
  await expect(first).toBeInViewport();

  const mapTop = (await map.boundingBox())!.y;
  const shareTop = (await share.boundingBox())!.y;
  expect(shareTop).toBeCloseTo(mapTop, 0);
  return { map: mapTop, share: shareTop, first: (await first.boundingBox())!.y };
}

for (const path of ["/cities/co/denver", "/cities/ny/new-york-city"]) {
  test(`${path} keeps the actions and first spot in place when Anton loads`, async ({ page }) => {
    const release = Promise.withResolvers<void>();
    let requested = false;
    await page.route((url) => antonFile.test(url.pathname), async (route) => {
      requested = true;
      await release.promise;
      await route.continue();
    });

    let before;
    try {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("button", { name: "Share guide" })).toBeEnabled();
      await expect.poll(() => requested).toBe(true);
      const archivo = await page.evaluate(async () => {
        const faces = await document.fonts.load('16px "Archivo Variable"');
        return faces.length;
      });
      expect(archivo).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.fonts.check("16px Anton"))).toBe(false);
      before = await guidePositions(page);
    } finally {
      release.resolve();
    }

    const anton = await page.evaluate(async () => {
      const faces = await document.fonts.load("16px Anton");
      await document.fonts.ready;
      return faces.length;
    });
    expect(anton).toBeGreaterThan(0);
    const after = await guidePositions(page);
    for (const key of ["map", "share", "first"] as const) {
      expect(Math.abs(after[key] - before[key]), `${key} vertical shift in pixels`).toBeLessThanOrEqual(2);
    }
  });
}
