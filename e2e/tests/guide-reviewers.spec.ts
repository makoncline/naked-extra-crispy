import { expect, test } from "@playwright/test";

const guide = "/cities/co/denver";

test("the guide reports full coverage while the filter counts ratings", async ({ page }) => {
  await page.goto(guide);
  const coverage = page.getByText("Across the full guide, 1 of 4 spots has more than one reviewer.");
  await expect(coverage).toBeVisible();
  await expect(page.getByRole("link", { name: "1 rating", exact: true })).toHaveCount(2);

  const props = JSON.parse(await page.locator("#__NEXT_DATA__").innerText()).props.pageProps;
  expect(props.spots).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "Cherry Creek Grill", reviewerCount: 1 }),
    expect.objectContaining({ name: "Prost", reviewerCount: 2 }),
  ]));
  expect(JSON.stringify(props)).not.toMatch(/"user(Id)?":|test-user-id|second-reviewer-id|Test User/);

  await page.getByRole("button", { name: "2+ ratings" }).click();
  await expect(page.getByText("2 spots · 4 ratings · Highest scores first")).toBeVisible();
  await expect(coverage).toBeVisible();
  await expect(page.locator("article h3")).toHaveText(["Cherry Creek Grill", "Prost"]);
  await expect(page.locator('article a[href$="#results"]')).toHaveText([
    "2 ratings from 1 reviewer", "2 ratings from 2 reviewers",
  ]);
});

for (const { path, name, id, reviewers } of [
  { path: "/cities/ny/new-york-city", name: "Hudson House", id: "hudson-house", reviewers: "1 reviewer" },
  { path: guide, name: "Prost", id: "cmxq7m8tg000008l6wxvar9v4", reviewers: "2 reviewers" },
]) {
  test(`${name} shows ${reviewers} on the narrow guide and spot page`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path);
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name }) });
    const add = card.getByRole("link", { name: "Add rating" });
    const summary = `2 ratings from ${reviewers}`;
    const ratings = card.getByRole("link", { name: summary });
    await add.click({ trial: true });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(ratings).toBeInViewport({ ratio: 1 });
    await ratings.click();
    await expect(page).toHaveURL(`/spots/${id}#results`);
    await expect(page.locator("#results").getByText(summary)).toBeInViewport();
    await expect(page.getByRole("article").first().getByText(`Rated by ${reviewers}`)).toBeVisible();
    await expect(page.getByRole("link", { name: "Read 2 ratings", exact: true })).toHaveAttribute("href", /#results$/);
  });
}
