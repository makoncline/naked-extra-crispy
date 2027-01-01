import path from "path";
import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import sharp from "sharp";
import { setupDatabase } from "../setup/setup";

const cloudinary = "https://api.cloudinary.com/v1_1/**/image/upload";
const uploadPath = path.join(process.cwd(), "public", "mainWing.webp");

let cleanup: () => Promise<void> = async () => {};

test.afterEach(async () => {
  await cleanup();
});

function interceptNextUpload(page: Page) {
  return new Promise<Route>((resolve, reject) => {
    page.route(cloudinary, resolve, { times: 1 }).catch(reject);
  });
}

const openAddWingPage = async ({
  page,
  context,
  mobile = false,
}: {
  page: Page;
  context: BrowserContext;
  mobile?: boolean;
}) => {
  const setup = await setupDatabase();
  cleanup = setup.cleanup;

  if (mobile) {
    await page.setViewportSize({ width: 390, height: 844 });
  }

  await context.addCookies([
    {
      name: "next-auth.session-token",
      value: setup.sessionToken,
      domain: "localhost",
      path: "/",
    },
  ]);

  await page.goto(`/spots/${setup.spot.id}/addWing`);
  await expect(page.getByRole("heading", { name: setup.spot.name })).toBeVisible();
  return setup.spot;
};

test("rating controls fit on one row on mobile", async ({ page, context }) => {
  await openAddWingPage({ page, context, mobile: true });
  const ratingButtons = page.getByRole("button", { name: /Rate \d+ out of 10/ });
  await expect(ratingButtons).toHaveCount(10);

  const firstBox = await ratingButtons.first().boundingBox();
  const lastBox = await ratingButtons.nth(9).boundingBox();

  expect(firstBox).not.toBeNull();
  expect(lastBox).not.toBeNull();
  expect(Math.abs((firstBox?.y ?? 0) - (lastBox?.y ?? 0))).toBeLessThan(2);
});

test("a portrait photo fits a small phone and crops to a bounded JPEG", async ({ page, context }) => {
  const upload = interceptNextUpload(page);

  await page.setViewportSize({ width: 320, height: 568 });
  await openAddWingPage({ page, context });

  const phonePhoto = await sharp({
    create: { width: 2400, height: 4800, channels: 3, background: "#d97706" },
  })
    .jpeg()
    .toBuffer();
  await page.locator("input#main").setInputFiles({
    name: "phone-photo.jpeg",
    mimeType: "image/jpeg",
    buffer: phonePhoto,
  });

  await expect(page.getByRole("dialog", { name: "Upload Preview" })).toBeVisible();
  const preview = page.getByAltText("Crop preview");
  await expect(preview).toBeInViewport({ ratio: 1 });
  const ratio = await preview.evaluate((image) => image.clientWidth / image.clientHeight);
  expect(ratio).toBeCloseTo(0.5, 2);
  const selection = await page.locator(".ReactCrop__crop-selection").boundingBox();
  expect(Math.abs(selection!.width - selection!.height)).toBeLessThan(1);
  await expect(page.getByRole("button", { name: "Looks Good!" })).toBeInViewport({ ratio: 1 });

  await page.getByRole("button", { name: "Looks Good!" }).click();

  await expect(page.getByRole("button", { name: "Uploading" })).toBeDisabled();
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(1);
  await expect(page.getByRole("progressbar", { name: "Upload progress" }))
    .toBeVisible();
  await expect(page.getByAltText("wing image")).toHaveCount(0);

  const route = await upload;
  const uploadBody = route.request().postDataBuffer()?.toString("latin1");
  await route.fulfill({ json: { public_id: "mock-main-image-id" } });

  await expect(page.locator('input[name="mainImageId"]')).toHaveValue(
    "mock-main-image-id"
  );
  await expect(page.getByAltText("wing image")).toBeVisible();
  await expect(page.getByAltText("wing image")).toHaveJSProperty(
    "naturalWidth",
    1600
  );
  expect(uploadBody).toContain('filename="phone-photo.jpg"');
  expect(uploadBody).toContain("Content-Type: image/jpeg");
});

test("upload details and retry stay accessible on a small phone", async ({ page, context }) => {
  const reason = "Upload preset must be whitelisted for unsigned uploads";
  let attempts = 0;
  await page.route(cloudinary, (route) => {
    if (++attempts === 1) {
      return route.fulfill({
        status: 400,
        json: { error: { message: reason, details: "x".repeat(2000) } },
      });
    }
    return route.fulfill({ json: { public_id: "retried" } });
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await openAddWingPage({ page, context });
  await page.locator("input#main").setInputFiles(uploadPath);
  await page.getByRole("button", { name: "Looks Good!" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("The upload failed");
  await expect(dialog.getByText(/Cloudinary response/)).toBeHidden();
  await dialog.getByText("Upload details").click();
  await expect(dialog.getByText(/Cloudinary response \(400(?: Bad Request)?\):/)).toContainText(reason);
  await expect(page.locator('input[name="mainImageId"]')).toHaveValue("");
  const retry = dialog.getByRole("button", { name: "Retry upload" });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await retry.click();
  await expect(page.locator('input[name="mainImageId"]')).toHaveValue("retried");
});

test("an unreadable photo offers a working file picker instead of a spinner", async ({ page, context }) => {
  await page.route(cloudinary, (route) => route.fulfill({ json: { public_id: "readable" } }));
  await page.setViewportSize({ width: 320, height: 568 });
  await openAddWingPage({ page, context });
  await page.locator("input#main").setInputFiles({
    name: "broken.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("broken"),
  });

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("Choose a JPG");
  await expect(dialog.getByRole("status", { name: "Loading" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Looks Good!" })).toHaveCount(0);
  const choose = dialog.getByRole("button", { name: "Choose another photo" });
  await expect(choose).toBeInViewport({ ratio: 1 });
  const picker = page.waitForEvent("filechooser");
  await choose.click();
  await (await picker).setFiles(uploadPath);
  await dialog.getByRole("button", { name: "Looks Good!" }).click();
  await expect(page.locator('input[name="mainImageId"]')).toHaveValue("readable");
});

test("canceling an upload lets the user retry the same photo", async ({ page, context }) => {
  const upload = interceptNextUpload(page);
  await openAddWingPage({ page, context });
  const input = page.locator("input#main");
  const save = page.getByRole("button", { name: "Looks Good!" });
  await input.setInputFiles(uploadPath);
  await save.click();
  const pending = await upload;
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit" })).toBeEnabled();

  await page.route(cloudinary, (route) => route.fulfill({ json: { public_id: "current" } }));
  await input.setInputFiles(uploadPath);
  await save.click();
  const field = page.locator('input[name="mainImageId"]');
  await expect(field).toHaveValue("current");
  await pending.fulfill({ json: { public_id: "canceled" } });
  await expect(page.getByRole("button", { name: "Remove main photo" })).toBeVisible();
  await expect(field).toHaveValue("current");
});

test("only a score and a current main photo are required to post once", async ({ page, context }) => {
  let uploads = 0;
  let saves = 0;
  await page.route("https://res.cloudinary.com/**", (route) => route.fulfill({ path: uploadPath }));
  await page.route(cloudinary, (route) =>
    route.fulfill({ json: { public_id: `photo-${++uploads}` } }));
  page.on("request", (request) => {
    if (request.url().includes("/api/trpc/auth.createWing")) saves++;
  });
  await page.setViewportSize({ width: 320, height: 568 });
  const spot = await openAddWingPage({ page, context });
  const submit = page.getByRole("button", { name: "Submit public rating" });
  await submit.click();
  await expect(page.getByText("Choose a score from 1 to 10.")).toBeInViewport();
  await expect(page.getByText("Add a main photo.")).toBeInViewport();
  await page.getByRole("button", { name: "Rate 7 out of 10" }).click();

  for (const id of ["main", "drum", "flat"]) {
    const picker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: new RegExp(id + " photo", "i") }).click();
    await (await picker).setFiles(uploadPath);
    await page.getByRole("button", { name: "Looks Good!" }).click();
    const field = page.locator(`input[name="${id}ImageId"]`);
    await expect(field).toHaveValue(/photo-\d/);
    await page.getByRole("button", { name: `Remove ${id} photo` }).click();
    await expect(field).toHaveValue("");
    await expect(page.getByAltText("wing image")).toHaveCount(0);
  }
  await submit.click();
  await expect(page.getByText("Add a main photo.")).toBeInViewport();
  expect(saves).toBe(0);

  await page.locator("input#main").setInputFiles(uploadPath);
  await page.getByRole("button", { name: "Looks Good!" }).click();
  await expect(page.locator('input[name="mainImageId"]')).toHaveValue("photo-4");
  await expect(page.locator("#add-wing").getByRole("alert")).toHaveCount(0);
  await submit.dblclick();
  await expect(page).toHaveURL(`/spots/${spot.id}`);
  await expect(page.getByRole("link", { name: "Read 2 ratings" })).toBeVisible();
  expect(saves).toBe(1);
});

test("a failed save leaves all entries on the add-wing page", async ({ page, context }) => {
  await page.route(cloudinary, (route) =>
    route.fulfill({ json: { public_id: "mock-main-image-id" } }));
  const spot = await openAddWingPage({ page, context });
  await page.locator("input#main").setInputFiles(uploadPath);
  await page.getByRole("button", { name: "Looks Good!" }).click();
  const photo = page.locator('input[name="mainImageId"]');
  await expect(photo).toHaveValue("mock-main-image-id");
  const score = page.getByRole("button", { name: "Rate 8 out of 10" });
  const review = page.getByRole("textbox", { name: "review" });
  await score.click();
  await review.fill("Crisp, with just enough sauce.");
  await context.clearCookies({ name: "next-auth.session-token" });
  const submit = page.getByRole("button", { name: "Submit" });
  await submit.click();

  await expect(page.getByText("Failed to add rating")).toBeVisible();
  await expect(page).toHaveURL(`/spots/${spot.id}/addWing`);
  await expect(photo).toHaveValue("mock-main-image-id");
  await expect(page.getByAltText("wing image")).toBeVisible();
  await expect(score).toHaveAttribute("aria-pressed", "true");
  await expect(review).toHaveValue("Crisp, with just enough sauce.");
  await expect(submit).toBeEnabled();
});
