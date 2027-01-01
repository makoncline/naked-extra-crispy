import { test, expect } from "@playwright/test";
import { setupDatabase, setupOtherUserSessionDatabase } from "../setup/setup";

let cleanup: () => Promise<void> = async () => {};

test.afterEach(async () => {
  await cleanup();
});

test("owner deletion removes the review from Back history and an open public tab on refetch", async ({
  browser,
  page,
  context,
}) => {
  const setup = await setupDatabase();
  cleanup = setup.cleanup;

  await context.addCookies([
    {
      name: "next-auth.session-token",
      value: setup.sessionToken,
      domain: "localhost",
      path: "/",
    },
  ]);

  page.on("dialog", async (dialog) => {
    await dialog.accept();
  });

  await page.goto("/");
  await page.goto(`/wings/${setup.wing.id}`);
  const deleteButton = page.getByRole("button", { name: "Delete rating" });
  await expect(deleteButton).toBeVisible();

  const reader = await browser.newPage();
  try {
    const [initialFetch] = await Promise.all([
      reader.waitForResponse((response) => response.url().includes("public.getWing")),
      reader.goto(page.url()),
    ]);
    expect(initialFetch.ok()).toBe(true);
    const review = reader.getByRole("article");
    await expect(review).toContainText(setup.wing.review);

    await page.bringToFront();
    await deleteButton.click();
    await expect(page).toHaveURL(`/spots/${setup.spot.id}`);
    await page.goBack();
    await expect(page).toHaveURL("/");

    await reader.bringToFront();
    await reader.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(reader.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(review).toHaveCount(0);
    expect((await reader.reload())?.status()).toBe(404);
  } finally {
    await reader.close();
  }
});

test("Delete returns the owner to the spot if another tab already deleted the rating", async ({
  page,
  context,
}) => {
  const setup = await setupDatabase();
  cleanup = setup.cleanup;

  await context.addCookies([
    {
      name: "next-auth.session-token",
      value: setup.sessionToken,
      domain: "localhost",
      path: "/",
    },
  ]);

  await page.goto("/");
  const [initialFetch] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("public.getWing")),
    page.goto(`/wings/${setup.wing.id}`),
  ]);
  expect(initialFetch.ok()).toBe(true);
  const deleteButton = page.getByRole("button", { name: "Delete rating" });
  await expect(deleteButton).toBeVisible();

  const deleted = await page.request.post("/api/trpc/auth.deleteWing", {
    data: { json: { wingId: setup.wing.id } },
  });
  await expect(deleted).toBeOK();

  page.once("dialog", (dialog) => dialog.accept());
  const [secondDelete] = await Promise.all([
    page.waitForResponse("**/api/trpc/auth.deleteWing**"),
    deleteButton.click(),
  ]);
  expect(secondDelete.status()).toBe(404);
  await expect(page).toHaveURL(`/spots/${setup.spot.id}`);
  await expect(page.getByText("No ratings yet.")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/");
});

test("non-creator does not see delete on the rating page", async ({
  page,
  context,
}) => {
  const setup = await setupOtherUserSessionDatabase();
  cleanup = setup.cleanup;

  await context.addCookies([
    {
      name: "next-auth.session-token",
      value: setup.sessionToken,
      domain: "localhost",
      path: "/",
    },
  ]);

  await page.goto(`/wings/${setup.wing.id}`);

  await expect(
    page.getByRole("button", { name: "Delete rating" })
  ).toHaveCount(0);
});
