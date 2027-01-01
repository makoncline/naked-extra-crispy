import { expect, test, type Page, type Response } from "@playwright/test";
import path from "node:path";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const spot = "Cherry Creek Grill";
const detail = "/spots/cherry-creek-grill";
const spotData = new RegExp(`/_next/data/[^/]+${detail}\\.json(?:\\?|$)`);

function isSpotNavigation(response: Response) {
  const request = response.request();
  return spotData.test(response.url()) &&
    request.method() === "GET" &&
    request.headers().purpose !== "prefetch";
}

const searchUrl = (name: string, pathname = "/") =>
  pathname + "?" + new URLSearchParams({ c: "smoke", filters: JSON.stringify({ name }) });

async function search(page: Page, name: string, pathname = "/") {
  const session = page.waitForResponse("**/api/auth/session");
  await page.goto(pathname + "?c=smoke");
  await session;
  if (pathname === "/map") {
    await page.getByRole("button", { name: "Search and filters" }).tap();
  }
  const input = page.getByRole("combobox", { name: "Name" });
  await input.fill(name);
  await expect(page.getByRole("option", { name: spot })).toBeVisible();
  await expect(page).toHaveURL(searchUrl(name, pathname));
  return input;
}

for (const choice of ["title", "photo", "keyboard"]) {
  test(`opening a spot by ${choice} keeps the search on Back`, async ({ page }) => {
    const name = choice === "keyboard" ? "Cherry" : spot;
    const input = await search(page, name);
    const listbox = page.getByRole("listbox", { includeHidden: true });

    // Release the navigation and any prefetches together after Base UI closes.
    const dismissed = Promise.withResolvers<void>();
    await page.route(spotData, async (route) => {
      await dismissed.promise;
      await route.continue();
    });
    let data: Promise<Response>;
    try {
      if (choice === "keyboard") {
        await input.press("ArrowDown");
        await input.press("Enter");
      } else if (choice === "title") {
        await page.locator(`#results article h3 a[href="${detail}"]`).tap();
      } else {
        await page.locator(`#results article .photos a[href="${detail}"]`).first().tap();
      }
      await listbox.waitFor({ state: "detached" });
      data = page.waitForResponse(isSpotNavigation);
    } finally {
      dismissed.resolve();
    }
    expect((await data).ok()).toBe(true);
    await expect(page).toHaveURL(detail);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(spot);

    await page.goBack();
    await expect(page).toHaveURL(searchUrl(name));
    await expect(input).toHaveValue(name);
    await expect(page.getByRole("heading", { level: 3, name: spot })).toBeVisible();
  });
}

test("leaving Name keeps the filter until the visitor deletes it", async ({ page }) => {
  const input = await search(page, spot);
  await input.press("Tab");
  await expect(page.getByRole("listbox", { includeHidden: true })).not.toBeAttached();
  await expect(input).not.toBeFocused();
  await expect(input).toHaveValue(spot);
  await expect(page).toHaveURL(searchUrl(spot));

  await input.selectText();
  await input.press("Backspace");
  await expect(input).toHaveValue("");
  await expect(page).toHaveURL("/?c=smoke");
  await expect(page.getByRole("heading", { name: "Mile High Pub" })).toBeVisible();
});

test("selecting a suggestion on the map applies its full name in place", async ({ page }) => {
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) =>
    route.fulfill({ path: path.join(__dirname, "../setup/maps.js"), contentType: "application/javascript" })
  );
  await search(page, "Cherry", "/map");
  await page.getByRole("option", { name: spot }).tap();
  await expect(page.getByRole("listbox", { includeHidden: true })).not.toBeAttached();
  await expect(page.getByRole("button", { name: "Search and filters" })).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(searchUrl(spot, "/map"));
  await expect(page.getByRole("article").getByRole("heading")).toHaveText(spot);
});
