import { expect, test, type Page } from "@playwright/test";
import { setupDatabase } from "../setup/setup";

test.use({ javaScriptEnabled: false });

async function restaurant(page: Page) {
  const script = page.locator('script[type="application/ld+json"]');
  return JSON.parse(await script.innerText());
}

test("a rated restaurant serves its local wing score, review and links in HTML", async ({
  page, baseURL,
}) => {
  const url = `${baseURL}/spots/bridge-grill`;
  await page.goto("/spots/bridge-grill?sort=rating");
  await expect(page).toHaveTitle(/Wings at Bridge Grill in Brooklyn, NY.*9\/10/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index,follow");
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", url);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", await page.title());
  await expect(page.getByRole("link", { name: "Read 1 rating" })).toHaveAttribute("href", /#results$/);
  await expect(page.getByRole("link", { name: "View rating permalink" })).toHaveAttribute("href", /^\/wings\/.+/);

  const data = await restaurant(page);
  expect(data).toMatchObject({
    "@type": "Restaurant", name: "Bridge Grill", url,
    address: {
      streetAddress: "22 Front St", addressLocality: "Brooklyn",
      addressRegion: "NY", addressCountry: "US",
    },
    geo: { latitude: 40.75, longitude: -73.99 },
    aggregateRating: { bestRating: 10, worstRating: 1, ratingValue: 9, ratingCount: 1 },
    review: [{
      author: { name: "Test User" },
      datePublished: "2022-06-01T00:00:00.000Z",
      reviewBody: "Bridge Grill",
      reviewRating: { bestRating: 10, worstRating: 1, ratingValue: 9 },
    }],
  });
  expect(data.description).toMatch(/Brooklyn, NY.*1 rating\. “Bridge Grill”/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", data.description);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", data.description);
});

test("an unrated restaurant still accepts ratings and has no canonical or invented data", async ({
  page, baseURL,
}) => {
  await page.goto("/spots/new-pub");
  await expect(page).toHaveTitle("Wings at New Pub in Brooklyn, NY");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,follow");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Add rating" })).toHaveAttribute("href", "/spots/new-pub/addWing");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${baseURL}/share-logo.jpg`);
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", "Naked Extra Crispy logo");
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute("content", "image/jpeg");
  const data = await restaurant(page);
  expect(data.name).toBe("New Pub");
  expect(data).not.toHaveProperty("aggregateRating");
  expect(data).not.toHaveProperty("review");
  expect(data).not.toHaveProperty("image");
});

test("a 9.3 average and each rating use the ten-point scale with a JPEG share photo", async ({
  page, request,
}) => {
  const { spot, sessionToken } = await setupDatabase();
  for (const review of ["  ", "Crispy wings.", "Great </script > wings."]) {
    const response = await request.post("/api/trpc/auth.createWing", {
      headers: { cookie: `next-auth.session-token=${sessionToken}` },
      data: { json: {
        spotId: spot.id, review, rating: 10, mainImageId: "wing-photo",
        drumImageId: null, flatImageId: null,
      } },
    });
    expect(response.ok()).toBeTruthy();
  }

  await page.goto(`/spots/${spot.id}`, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/Test City, TS.*9\.3\/10/);
  const data = await restaurant(page);
  expect(data.address).toMatchObject({ addressLocality: "Test City", addressRegion: "TS" });
  expect(data.aggregateRating).toMatchObject({
    ratingValue: 9.3, ratingCount: 4, bestRating: 10, worstRating: 1,
  });
  expect(data.review).toHaveLength(4);
  for (const [index, review] of data.review.entries()) {
    expect(review.reviewRating).toMatchObject({
      ratingValue: index === 3 ? 7 : 10, bestRating: 10, worstRating: 1,
    });
    expect(new Date(review.datePublished).toISOString()).toBe(review.datePublished);
  }
  expect(data.review.filter((review: object) => !("reviewBody" in review))).toHaveLength(1);
  expect(data.image[0]).toMatch(/^https:\/\/res\.cloudinary\.com\/.*\/wing-photo$/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content", /^https:\/\/res\.cloudinary\.com\/.*\/c_fill,w_1200,h_630,q_auto,g_auto,f_jpg\/wing-photo$/
  );
  await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute("content", "image/jpeg");
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", "Wings at Test Spot");
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");
});
