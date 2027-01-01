import { readFileSync } from "node:fs";
import path from "node:path";
import { devices, expect, test } from "@playwright/test";
import { siteConfig } from "../../src/siteConfig";
import { cleanupTestUsers, createTestSession } from "../setup/setup";

const userAgent = devices["Pixel 5"].userAgent;
test.use({ userAgent });

test("a tagged add-spot visit survives sign-in and counts only a new restaurant", async ({
  page, context, browser, baseURL, request,
}) => {
  const userId = crypto.randomUUID();
  const campaign = "new-" + crypto.randomUUID();
  const duplicate = "dup-" + crypto.randomUUID();
  // The same Google place must keep its ID across both form loads.
  const places = readFileSync(path.join(__dirname, "../setup/places.js"), "utf8")
    .replace("crypto.randomUUID()", `"${userId}-" + name`);
  await page.route("https://maps.googleapis.com/maps/api/js**", route =>
    route.fulfill({ body: places, contentType: "application/javascript" }));
  await page.route("https://accounts.google.com/**", route => route.fulfill({ body: "Google" }));

  async function addSpot() {
    await page.getByRole("combobox").fill("Alpha");
    await page.getByRole("option", { name: "Alpha Wings" }).click();
    await page.getByRole("button", { name: "Add spot", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alpha Wings");
  }

  async function openTaggedForm(tag: string) {
    const opened = page.waitForResponse("**/api/visits");
    await page.goto("/spots/add?c=" + tag);
    const start = await opened;
    expect(start.status()).toBe(204);
    const visit = start.request().postDataJSON();
    expect(visit).toMatchObject({ campaign: tag, landing: "addSpot", event: "spotStart" });
    return visit;
  }

  const visit = await openTaggedForm(campaign);
  const fakeSave = await request.post("/api/visits", {
    headers: { "sec-fetch-site": "same-origin", "user-agent": userAgent },
    data: { ...visit, event: "spotSaved" },
  });
  expect(fakeSave.status()).toBe(400);

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL("https://accounts.google.com/**");
  const token = await createTestSession(userId);
  const report = await browser.newPage({ baseURL });
  const count = (tag: string, label: string) => report.getByRole("article")
    .filter({ has: report.getByRole("heading", { name: tag, exact: true }) })
    .locator(`dt:text-is("${label}") + dd`);
  try {
    await context.addCookies([{ name: "next-auth.session-token", value: token, url: baseURL }]);
    await page.goto("/spots/add");
    await addSpot();
    const spotUrl = page.url();

    await report.context().addCookies([{
      name: "next-auth.session-token", value: await createTestSession(siteConfig.adminUserIds[0]!), url: baseURL,
    }]);
    await report.goto("/growth");
    await expect(count(campaign, "Visits")).toHaveText("1");
    await expect(count(campaign, "Add spot opened")).toHaveText("1");
    await expect(count(campaign, "New spot saved")).toHaveText("1");
    await expect(count(campaign, "Started")).toHaveText("0");
    await expect(count(campaign, "Signed-in form")).toHaveText("0");

    const form = page.waitForResponse("**/api/visits");
    await page.getByRole("link", { name: "Add rating" }).click();
    expect((await form).request().postDataJSON()).toMatchObject({ id: visit.id, event: "formView" });

    const secondVisit = await openTaggedForm(duplicate);
    expect(secondVisit.id).not.toBe(visit.id);
    await addSpot();
    await expect(page).toHaveURL(spotUrl);
    await report.reload();
    await expect(count(campaign, "Visits")).toHaveText("1");
    await expect(count(campaign, "Started")).toHaveText("1");
    await expect(count(campaign, "Signed-in form")).toHaveText("1");
    await expect(count(duplicate, "Add spot opened")).toHaveText("1");
    await expect(count(duplicate, "New spot saved")).toHaveText("0");
  } finally {
    await report.close();
    await cleanupTestUsers(userId);
  }
});
