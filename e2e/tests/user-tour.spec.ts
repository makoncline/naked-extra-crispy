import { test, expect } from "@playwright/test";
import { setupDatabase } from "../setup/setup";

let cleanup: () => Promise<void> = async () => {};
let spotId = "";
let sessionToken = "";

test.beforeEach(async () => {
  const setup = await setupDatabase();
  cleanup = setup.cleanup;
  spotId = setup.spot.id;
  sessionToken = setup.sessionToken;
});

test.afterEach(async () => {
  await cleanup();
});

test("user can view the homepage", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/Naked Extra Crispy/);

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveText(/Naked Extra Crispy/);

  const artwork = page.locator(".poster img");
  await expect(artwork).toHaveCount(1);
  await expect(artwork).toHaveAttribute("src", /wordmark/);
  await expect(artwork).toBeVisible();

  await expect(page.getByText("A site for wing enthusiasts")).toBeVisible();
});

test("feedback reaches the thank-you page without emailing during tests", async ({ page }) => {
  let attempts = 0;
  await page.route("**/send-email**", async (route) => {
    attempts++;
    await route.fulfill({ status: 204 });
  });
  await page.goto("/");
  await page.getByText("Have feedback? Send me a message").click();
  await page.getByLabel("Email", { exact: true }).fill("test@example.com");
  await page.getByLabel("Message", { exact: true }).fill("Test feedback");
  await page.getByRole("button", { name: "Send Email" }).click();
  await expect(page).toHaveURL(/\/thanks$/);
  expect(attempts).toBe(0);
});

test("a signed-in visitor can open the account menu and sign out", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "next-auth.session-token", value: sessionToken, url: baseURL },
  ]);
  await page.goto("/");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Account" })).toHaveCount(0);
});

test("phone visitors can find a wing spot and open its ratings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(`#${spotId}`)).toBeAttached();
  await page.getByRole("link", { name: "Find wings" }).click();
  await expect(page.locator("#search")).toBeInViewport();
  const firstSpot = page.locator("#results article").first();
  const name = await firstSpot.getByRole("heading").innerText();
  await firstSpot.getByRole("link", { name: /^View / }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name, { ignoreCase: true });
  await expect(page.locator("#results")).toBeVisible();
});

test("wing roulette opens a spot from the directory", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(`#${spotId}`)).toBeAttached();
  const destinations = await page.locator("#results h3 a").evaluateAll((links) =>
    links.map((link) => link.getAttribute("href"))
  );
  await page.getByRole("button", { name: "Wing roulette" }).click();
  await page.waitForURL(/\/spots\/[^/]+$/);
  const destination = new URL(page.url()).pathname;
  expect(destinations).toContain(destination);
  await expect(page.getByRole("heading", { name: "Wing ratings" })).toBeVisible();
  const addRating = page.getByRole("link", { name: "Add rating" });
  await expect(addRating).toBeVisible();
  await expect(addRating).toHaveAttribute("href", `${destination}/addWing`);
});

test("catch-all API routes return JSON", async ({ request }) => {
  const sessionResponse = await request.get("/api/auth/session");
  expect(sessionResponse.status()).toBe(200);
  expect(sessionResponse.headers()["content-type"]).toContain("application/json");
  expect(await sessionResponse.json()).toEqual({});

  const spotsResponse = await request.get("/api/trpc/public.getAllSpots");
  expect(spotsResponse.status()).toBe(200);
  expect(spotsResponse.headers()["content-type"]).toContain("application/json");
});

test("spot detail hydrates with a stable date", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    timezoneId: "America/Denver",
  });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  try {
    const sessionResponse = page.waitForResponse("**/api/auth/session");
    await page.goto(`/spots/${spotId}`);
    await sessionResponse;

    await expect(page.getByText("3/6/2023")).toBeVisible();
    expect(
      consoleErrors.filter(
        (message) =>
          message.includes("Minified React error #418") ||
          message.toLowerCase().includes("hydration")
      )
    ).toEqual([]);
  } finally {
    await context.close();
  }
});

for (const route of ["/spots", "/map"]) {
  test(`search input disables browser/password-manager autofill on ${route}`, async ({
    page,
  }) => {
    await page.goto(route);

    const form = page.locator("form", { has: page.locator("#spot-autocomplete") });
    const searchInput = page.locator("#spot-autocomplete");

    await expect(form).toHaveAttribute("autocomplete", "off");
    await expect(form).toHaveAttribute("data-lpignore", "true");

    await expect(searchInput).toHaveAttribute("type", "search");
    await expect(searchInput).toHaveAttribute("autocomplete", "off");
    await expect(searchInput).toHaveAttribute("autocorrect", "off");
    await expect(searchInput).toHaveAttribute("autocapitalize", "none");
    await expect(searchInput).toHaveAttribute("spellcheck", "false");
    await expect(searchInput).toHaveAttribute("name", "spot-search");
    await expect(searchInput).toHaveAttribute("data-lpignore", "true");
    await expect(searchInput).toHaveAttribute("data-1p-ignore", "true");
    await expect(searchInput).toHaveAttribute("data-form-type", "other");
  });
}
