import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const maps = readFileSync(path.join(__dirname, "../setup/maps.js"), "utf8");
const filters = (name: string) => "?filters=" + encodeURIComponent(JSON.stringify({ name }));

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.route("https://maps.googleapis.com/maps/api/js**", (route) => route.fulfill({
    contentType: "application/javascript",
    body: maps + `
      window.google.maps.Map = class extends window.google.maps.Map {
        constructor(element) {
          super(element);
          if (!element.clientWidth || !element.clientHeight) throw new Error("Hidden map");
        }
      };
    `,
  }));
});

for (const [route, name] of [["/spots", "ShaWING"], ["/", "Test Spot"]] as const) {
  test(`the inline map on ${route} returns to the filtered directory for ${name}`, async ({ page }) => {
    await page.goto(route + filters(name));
    const input = page.getByRole("combobox", { name: "Name" });
    await expect(input).toHaveValue(name);
    await page.getByRole("button", { name: "Show map" }).click();
    await page.getByRole("button", { name: "View in directory" }).click();
    await expect(page).toHaveURL(route + filters(name));
    await expect(input).toHaveValue(name);
    await expect(page.locator("#results h3").first()).toHaveText(name);
    await expect(page.locator("#results h3").filter({ hasNotText: name })).toHaveCount(0);
  });
}

test("a spot without coordinates links from the map to the filtered directory", async ({ page }) => {
  await page.goto("/map" + filters("Test Spot"));
  await page.getByRole("link", { name: "View in directory" }).click();
  await expect(page.getByRole("combobox", { name: "Name" })).toHaveValue("Test Spot");
  await expect(page.locator('#results h3 a[href="/spots/test-spot"]')).toHaveText("Test Spot");
});

test("clearing a mobile-only map search restores fixed pins and the list", async ({ page }) => {
  await page.goto("/map" + filters("ShaWING"));
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const directory = page.getByRole("link", { name: "View in directory" });
  await expect(directory).toBeVisible();
  await button("Browse by state").click();
  await expect(button(/Colorado 1/)).toBeVisible();
  await button("Close state map").click();
  await button(/ShaWING/).click();
  await expect(button("Lake Grill, 10.0 out of 10")).toBeInViewport();
  await button("List").click();
  const list = page.getByRole("group", { name: "Spots in view" });
  await expect(list.getByText("ShaWING")).toHaveCount(0);
  await list.getByRole("button", { name: /Lake Wings/ }).click();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText("Lake Wings");
  await button("Search and filters").click();
  await page.getByRole("combobox", { name: "Name" }).fill("ShaWING");
  await page.getByRole("option", { name: /ShaWING/ }).click();
  await directory.click();
  await expect(page.getByRole("combobox", { name: "Name" })).toHaveValue("ShaWING");
  await expect(page.locator("#results h3")).toHaveText(["ShaWING"]);
});
