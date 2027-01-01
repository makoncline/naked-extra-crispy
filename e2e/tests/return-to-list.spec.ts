import { expect, test, type Locator } from "@playwright/test";

test.use({ viewport: { width: 390, height: 640 } });

const guide = "/cities/ny/new-york-city";

async function screenY(link: Locator) {
  return link.evaluate((element) => element.getBoundingClientRect().top);
}

async function openDeepLink(link: Locator) {
  await link.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(link).toBeInViewport();
  expect(await link.page().evaluate(() => window.scrollY > window.innerHeight)).toBe(true);
  const y = await screenY(link);
  await link.click();
  return y;
}

async function expectPosition(link: Locator, y: number) {
  await expect(link).toBeInViewport();
  await expect.poll(async () => Math.abs((await screenY(link)) - y)).toBeLessThanOrEqual(2);
}

test("Back and Forward restore the guide and review, but a fresh guide link starts at the top", async ({ page }) => {
  await page.goto(guide);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  const restaurant = page.getByRole("article").filter({ hasText: "Uptown Wings" });
  const quote = restaurant.getByRole("link", { name: /Read review/ });
  const quoteY = await openDeepLink(quote);
  await expect(page).toHaveURL(/\/wings\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Uptown Wings");
  const review = page.url();
  const footer = page.getByRole("contentinfo").getByRole("link", { name: "New York City wing guide" });
  await footer.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const footerY = await screenY(footer);

  await page.goBack();
  await expect(page).toHaveURL(guide);
  await expectPosition(quote, quoteY);

  await page.goForward();
  await expect(page).toHaveURL(review);
  await expectPosition(footer, footerY);
  await footer.click();
  await expect(page).toHaveURL(guide);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Best wings in New York City");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("Back restores the guide filter and the selected quote", async ({ page }) => {
  await page.goto("/cities/co/denver");
  const multiple = page.getByRole("button", { name: "2+ ratings" });
  await multiple.click();
  await expect(multiple).toHaveAttribute("aria-pressed", "true");
  const restaurant = page.getByRole("article").filter({ hasText: "Prost" });
  const quote = restaurant.getByRole("link", { name: /Read 2022 review/ });
  const quoteY = await openDeepLink(quote);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prost");

  await page.goBack();
  await expect(page).toHaveURL("/cities/co/denver");
  await expect(multiple).toHaveAttribute("aria-pressed", "true");
  await expectPosition(quote, quoteY);
});

test("Back restores the selected city and the photo in the directory", async ({ page }) => {
  await page.goto("/spots");
  const city = page.getByRole("combobox", { name: "City" });
  await city.click();
  await page.getByRole("option", { name: "New York City", exact: true }).click();
  await expect(page).toHaveURL(/filters=/);
  const directory = page.url();
  const photo = page.getByRole("link", { name: "View Uptown Wings" });
  const photoY = await openDeepLink(photo);
  await expect(page).toHaveURL("/spots/uptown-wings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Uptown Wings");

  await page.goBack();
  await expect(page).toHaveURL(directory);
  await expect(city).toHaveText("New York City");
  await expectPosition(photo, photoY);
});

test("a ratings link in the guide lands on the spot's ratings", async ({ page }) => {
  await page.goto(guide);
  await page.locator('a[href="/spots/hudson-house#results"]').click();
  await expect(page).toHaveURL("/spots/hudson-house#results");
  await expect(page.locator("#results article").first()).toBeInViewport();
  await expect(page.getByRole("heading", { level: 1 })).not.toBeInViewport();
});
