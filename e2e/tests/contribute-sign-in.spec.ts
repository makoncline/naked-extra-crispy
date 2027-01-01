import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 700 } });

test.beforeEach(async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "Google" }));
});

for (const [path, heading, back] of [
  ["/spots/cherry-creek-grill/addWing", "Cherry Creek Grill", "/spots/cherry-creek-grill"],
  ["/spots/add", "Add a wing spot", "/spots"],
] as const) {
  test(`${path} waits for a click after Back or cancellation and retries with a clean callback`, async ({ page }) => {
    const callbacks: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/auth/signin/google")) {
        callbacks.push(request.postDataJSON().callbackUrl);
      }
    });

    await page.goto(path);
    const main = page.getByRole("main");
    const google = main.getByRole("button", { name: "Continue with Google" });
    const returnLink = main.getByRole("link", { name: /Back to/ });
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(returnLink).toHaveAttribute("href", back);
    await expect(main).toContainText("open this page in your browser");
    if (path.endsWith("/addWing")) {
      await expect(main).toContainText("one score from 1–10 and one main wing photo");
      await expect(main).toContainText("A written review and extra photos are optional");
      await expect(main).toContainText("Your score, review and photos are public");
      await expect(main).toContainText("Your Google profile name may appear publicly with your review");
    }
    await expect(google).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(callbacks).toEqual([]);
    await google.click();
    await page.waitForURL("https://accounts.google.com/**");
    expect(callbacks).toEqual([path]);

    await page.goBack();
    await expect(page).toHaveURL(path);
    await expect(google).toBeEnabled();
    await returnLink.click();
    await expect(page).toHaveURL(back);
    expect(callbacks).toEqual([path]);

    await page.goto(path + "?error=AccessDenied");
    await expect(main.getByRole("alert")).toContainText("Sign-in did not finish");
    expect(callbacks).toEqual([path]);
    await google.click();
    await page.waitForURL("https://accounts.google.com/**");
    expect(callbacks).toEqual([path, path]);
  });
}

test("an unknown restaurant offers retry and a way back without starting a rating or sign-in", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/visits" || path === "/api/auth/signin/google") requests.push(path);
  });
  await page.goto("/spots/missing-spot/addWing");
  const error = page.getByRole("heading", { name: "We could not load this spot" });
  await expect(error).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  const retry = page.waitForResponse("**/api/trpc/public.getSpotName**");
  await page.getByRole("button", { name: "Try again" }).click();
  await retry;
  await expect(error).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to spots" })).toHaveAttribute("href", "/spots");
  expect(requests).toEqual([]);
});
