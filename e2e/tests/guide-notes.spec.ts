import { expect, test } from "@playwright/test";

for (const { path, name, year, score } of [
  { path: "/cities/ny/new-york-city", name: "Hudson House", year: 2023, score: 10 },
  { path: "/cities/co/denver", name: "Mile High Pub", year: 2022, score: 7 },
]) {
  test(`the guide links the quote for ${name} to its original rating`, async ({ page }) => {
    await page.goto(path);
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name }) });
    const review = card.getByRole("link", { name: /Read review/ });
    await expect(review.locator("blockquote")).toHaveText(`“${name}”`);
    await expect(review).toContainText(`Last rated in ${year}`);
    await expect(review).toHaveAttribute("href", /^\/wings\/[^/]+$/);
    await review.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    const rating = page.getByRole("article");
    await expect(rating.locator(".rating")).toHaveText(`${score}/10`);
    await expect(rating.getByText(name, { exact: true })).toBeVisible();
    await expect(rating.getByText(`6/1/${year}`)).toBeVisible();
  });
}

test("a blank rating keeps the earlier quote and its own review link", async ({ page }) => {
  await page.goto("/cities/co/denver");
  const card = page.getByRole("article").filter({ hasText: "Prost" });
  const review = card.getByRole("link", { name: /Read 2022 review/ });
  await expect(review.locator("blockquote")).toHaveText("“The pepper sauce stood out.”");
  await expect(review).toContainText("Last rated in 2023");
  await review.click();
  await expect(page).toHaveURL(/\/wings\/[^/]+$/);
  await expect(page.getByRole("article")).toContainText("The pepper sauce stood out.");
  await expect(page.getByRole("article")).toContainText("6/1/2022");
});

test("the spot directory keeps its compact cards", async ({ page }) => {
  await page.goto("/spots");
  await expect(page.getByRole("heading", { name: "Hudson House" })).toBeVisible();
  await expect(page.locator('article a[href^="/wings/"]')).toHaveCount(0);
  await expect(page.locator("article blockquote")).toHaveCount(0);
});
