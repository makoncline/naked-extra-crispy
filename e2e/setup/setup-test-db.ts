import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { execSync } from "child_process";
import path from "path";
import fs from "fs";

const testDbPath = path.join(process.cwd(), "test.db");
const testDbUrl = `file:${testDbPath}`;

const prisma = new PrismaClient({
  adapter: new PrismaLibSql({ url: testDbUrl }),
});

async function verifyDatabaseSetup() {
  try {
    await Promise.all([
      prisma.user.findFirst(),
      prisma.spot.findFirst(),
      prisma.wing.findFirst(),
      prisma.image.findFirst(),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function setupTestDatabase() {
  try {
    await resetTestDatabase();
  } finally {
    await prisma.$disconnect();
  }
}

async function resetTestDatabase() {
  console.log("🔄 Setting up test database...");

  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    fs.rmSync(testDbPath + suffix, { force: true });
  }

  // Push schema
  console.log("📝 Pushing schema...");
  execSync(
    `pnpm exec prisma db push --schema=${path.join(
      process.cwd(),
      "prisma",
      "schema.prisma"
    )}`,
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: testDbUrl,
        TURSO_DATABASE_URL: testDbUrl,
        // Prisma 7 schema engine intermittently fails here without trace logging.
        RUST_LOG: "trace",
      },
    }
  );

  const [mode] = await prisma.$queryRaw<{ journal_mode: string }[]>`PRAGMA journal_mode = WAL`;
  if (mode?.journal_mode !== "wal") {
    throw new Error("Could not enable WAL for test.db");
  }

  // Verify schema
  if (!(await verifyDatabaseSetup()))
    throw new Error("Database verification failed");
  console.log("✅ Schema verified");

  // Seed database
  await seedTestDb();
  console.log("✅ Seeded test data");

  // Final verification
  if (!(await verifyDatabaseSetup()))
    throw new Error("Final verification failed");
  console.log("✅ Final verification passed");
}

async function seedTestDb() {
  const user = await prisma.user.create({
    data: {
      id: "test-user-id",
      name: "Test User",
      email: "test@example.com",
    },
  });
  const secondReviewer = await prisma.user.create({
    data: { id: "second-reviewer-id", name: user.name },
  });

  const spot = await prisma.spot.create({
    data: {
      id: "test-spot",
      name: "Test Spot",
      city: "Test City",
      state: "TS",
      user: { connect: { id: user.id } },
    },
  });

  for (const { id: spotId, name, city, state = "NY", lat = 40.75, lng, address, ratings, reviews, reviewerIds } of [
    { name: "Mile High Pub", city: "Denver", state: "CO", lat: 39.74, lng: -104.99, ratings: [7] },
    { name: "Cherry Creek Grill", city: "Denver", state: "CO", lat: 39.74, lng: -104.95, ratings: [8, 10] },
    {
      id: "clmtxv47c0005mh0811uwasff", name: "Park Burger - RiNo", city: "Denver", state: "CO",
      lat: 39.76, lng: -104.98, ratings: [8], reviews: ["The dry rub had a smoky finish."],
    },
    {
      id: "clq5bmy6b0004l5087xhwdd3u", name: "ShaWING", city: "Denver", state: "CO",
      lat: 39.73, lng: -104.97, ratings: [5], reviews: ["Mild sauce and crisp skin."],
    },
    {
      id: "cmxq7m8tg000008l6wxvar9v4", name: "Prost", city: "Denver", state: "CO",
      lat: 39.77, lng: -105.14, ratings: [6, 6], reviews: ["The pepper sauce stood out.", "  "],
      reviewerIds: [user.id, secondReviewer.id],
    },
    { name: "Lake Wings", city: "Buffalo", lat: 42.88, lng: -78.876, ratings: [8, 9] },
    { name: "Lake Tavern", city: "Buffalo", lat: 42.88, lng: -78.87, ratings: [7] },
    { name: "Lake Grill", city: "Rochester", lat: 43.16, lng: -77.61, ratings: [10] },
    { name: "College Pub", city: "Amherst", lat: 42.98, lng: -78.8, ratings: [10] },
    { name: "Hudson House", city: "New York", lng: -74, ratings: [8, 10] },
    { name: "Bridge Grill", city: "Brooklyn", lng: -73.99, address: "Bridge Grill, 22 Front St, Brooklyn, NY", ratings: [9] },
    { name: "Astoria Bar", city: "Queens", lng: -73.92, ratings: [9] },
    { name: "Ferry Pub", city: "Staten Island", lng: -74.08, ratings: [8] },
    { name: "Park Diner", city: "Manhattan", lng: -73.98, ratings: [7] },
    { name: "Court Pub", city: "Bronx", lng: -73.91, ratings: [6] },
    { id: "clef07mg20001lf08o9q69f34", name: "Unverified entry", city: "New York", lng: -74, ratings: [] },
    { name: "Uptown Wings", city: "The Bronx", lng: -73.89, ratings: [5] },
    { name: "Market Tavern", city: "New York City", lng: -73.97, ratings: [4] },
    { name: "New Pub", city: "Brooklyn", lng: -73.95, ratings: [] },
    { name: "New Cafe", city: "New York City", lng: -73.96, ratings: [] },
    { name: "Prairie Pub", city: "Manhattan", state: "KS", lat: 39.18, lng: -96.57, ratings: [10] },
  ]) {
    const id = spotId ?? name.toLowerCase().replaceAll(" ", "-");
    await prisma.spot.create({
      data: {
        id, name, city, state, userId: user.id,
        place: { create: { id, name, city, state, lat, lng, address } },
        wings: { create: ratings.map((rating, index) => ({
          userId: reviewerIds?.[index] ?? user.id, review: reviews?.[index] ?? name, rating,
          createdAt: new Date(Date.UTC(2022 + index, 5, 1)),
        })) },
      },
    });
  }

  const wing = await prisma.wing.create({
    data: {
      id: "test-wing",
      review: "Test Review",
      rating: 5,
      spot: { connect: { id: spot.id } },
      user: { connect: { id: user.id } },
    },
  });

  await prisma.image.create({
    data: {
      id: "test-image",
      key: "test-key",
      type: "wing",
      restaurant: { connect: { id: spot.id } },
      wing: { connect: { id: wing.id } },
      user: { connect: { id: user.id } },
    },
  });
}

if (require.main === module) {
  setupTestDatabase()
    .then(() => {
      console.log("✅ Test database setup complete");
    })
    .catch((error) => {
      console.error("❌ Test database setup failed:", error);
      process.exitCode = 1;
    });
}

export { setupTestDatabase };
