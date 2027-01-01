import { expect, test } from "@playwright/test";

test("wing photos use automatic delivery, JPEG sharing and a local fallback", async ({ page }) => {
  await page.goto("/wings/test-wing", { waitUntil: "domcontentloaded" });
  const src = await page.getByAltText("Wings, photo 1").getAttribute("src");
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
