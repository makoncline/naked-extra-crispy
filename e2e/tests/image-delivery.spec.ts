import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.describe("share artwork in the initial HTML", () => {
  test.use({ javaScriptEnabled: false });

  for (const [path, image, alt] of [
    ["/", "/share-logo.jpg", "Naked Extra Crispy logo"],
    ["/cities/co/denver", "/og-denver.jpg", "Naked Extra Crispy guide to the best wings in the Denver area"],
    ["/cities/ny/new-york-city", "/og-nyc.jpg", "Naked Extra Crispy guide to the best wings in New York City"],
  ] as const) {
    test(`${path} links to one 1200 × 630 JPEG`, async ({ page, request, baseURL }) => {
      const response = await page.goto(path + "?c=share-guide", { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(200);
      const preview = page.locator('meta[property="og:image"]');
      await expect(preview).toHaveCount(1);
      await expect(preview).toHaveAttribute("content", baseURL + image);
      await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", alt);
      await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute("content", "image/jpeg");
      await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
      await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");

      const artwork = await request.get(image);
      expect(artwork.status()).toBe(200);
      expect(artwork.headers()["content-type"]).toBe("image/jpeg");
      expect(await sharp(await artwork.body()).metadata()).toMatchObject({
        format: "jpeg", width: 1200, height: 630,
      });
    });
  }
});

test("wing photos use automatic delivery, JPEG sharing and a local fallback", async ({ page }) => {
  await page.goto("/wings/test-wing", { waitUntil: "domcontentloaded" });
  const photo = page.getByAltText("Wings at Test Spot, photo 1");
  await expect(photo).toHaveAttribute("loading", "eager");
  const src = await photo.getAttribute("src");
  expect(src?.split(/[,/]/)).toEqual(expect.arrayContaining([
    "test-key", "c_fill", "w_800", "h_800", "ar_1:1", "q_auto", "f_auto",
  ]));

  const share = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(share?.split(/[,/]/)).toEqual(expect.arrayContaining([
    "test-key", "w_1200", "h_630", "f_jpg",
  ]));

  await page.goto("/spots/new-pub");
  const fallback = page.getByAltText("No wing photo yet");
  await expect(fallback).toHaveAttribute("src", /^\/.*mainWing.*\.webp$/);
  await fallback.evaluate((image: HTMLImageElement) => image.decode());
});
