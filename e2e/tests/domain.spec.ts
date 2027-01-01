import { expect, test } from "@playwright/test";

const alias = "naked-extra-crispy.vercel.app";
const canonical = "nakedextracrispy.com";

function onHost(host: string) {
  return { headers: { Host: host }, maxRedirects: 0 };
}

for (const path of ["/", "/cities/co/denver?c=smoke"]) {
  test(`the Vercel alias permanently redirects ${path}`, async ({ request }) => {
    const response = await request.get(path, onHost(alias));
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`https://${canonical}${path}`);
  });
}

for (const host of [
  canonical,
  `www.${canonical}`,
  "naked-extra-crispy-git-main-team.vercel.app",
  "naked-extra-crispyxvercel.app",
  "naked-extra-crispy.vercelxapp",
  "localhost",
]) {
  test(`${host} serves the homepage directly`, async ({ request }) => {
    const response = await request.get("/", onHost(host));
    expect(response.status()).toBe(200);
  });
}

test("the Vercel alias passes requests through to the visits API", async ({ request }) => {
  const response = await request.get("/api/visits", onHost(alias));
  expect(response.status()).toBe(405);
});

for (const host of [canonical, "localhost"]) {
  test(`${host} serves the IndexNow proof directly`, async ({ request }) => {
    const key = "71fa81ba0baacb19775b11ccf5f6defc";
    const response = await request.get(`/${key}.txt`, onHost(host));
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe(key);
  });
}
