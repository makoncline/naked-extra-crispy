import { expect, test } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { growthReport } from "../../src/server/growthReport";
import { siteConfig } from "../../src/siteConfig";

async function createTables(prisma: PrismaClient) {
  await prisma.$executeRaw`CREATE TABLE GuideVisit (
    createdAt DATETIME, landing TEXT, source TEXT, campaign TEXT,
    engaged DATETIME, maps DATETIME, share DATETIME, ratingStart DATETIME,
    formView DATETIME, photo DATETIME, saved DATETIME, spotStart DATETIME, spotSaved DATETIME
  )`;
  await prisma.$executeRaw`CREATE TABLE Wing (userId TEXT, createdAt DATETIME)`;
  await prisma.$executeRaw`CREATE TABLE User (id TEXT PRIMARY KEY)`;
  await prisma.$executeRaw`CREATE TABLE Account (id TEXT PRIMARY KEY, userId TEXT, provider TEXT, providerAccountId TEXT)`;
  await prisma.$executeRaw`CREATE TABLE Spot (userId TEXT, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
}

test("the report combines placements, separates shared links and dates each reviewer by their first rating", async () => {
  const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: ":memory:" }) });
  const now = Date.parse("2027-01-01T12:00:00Z");
  const weekAgo = now - 7 * 86_400_000;
  try {
    await createTables(prisma);
    const empty = await growthReport(prisma, 7, now);
    expect(empty.accountYears).toEqual([]);
    expect(empty.totals.visits).toBe(0);
    expect(empty.totals).toMatchObject({ spotStart: 0, spotSaved: 0 });
    expect(empty.placements).toEqual([]);
    expect(empty.otherTraffic).toEqual([]);
    expect(empty.untaggedTiming).toEqual({
      visits: 0, clusteredVisits: 0, clusteredUnengaged: 0, clusters: 0, largestCluster: 0,
    });
    expect(empty.allTimeAccounts).toEqual({
      googleLinked: 0, rated: 0, spotOnly: 0, neither: 0, unlinked: 0, unlinkedRated: 0,
    });

    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged, maps, share, ratingStart, formView, photo, saved) VALUES
        (${weekAgo}, 'denver', 'reddit', 'smoke-test', ${now}, ${now}, ${now}, ${now}, ${now}, ${now}, ${now}),
        ('2027-01-01T10:00:00Z', 'denver', 'direct', 'smoke-test', ${now}, ${now}, ${now}, ${now}, ${now}, ${now}, ${now})`;
    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged, maps) VALUES
        ('2027-01-01 11:30:00', 'denver', 'reddit', 'smoke-test', NULL, NULL),
        (${now}, 'home', 'direct', 'flyer', NULL, NULL),
        (${now}, 'home', 'direct', 'flyer', NULL, NULL),
        (${now}, 'home', 'google', 'untagged', NULL, NULL),
        (${now}, 'spot', 'direct', 'share-spot', NULL, NULL),
        ('2026-12-25 11:59:59', 'denver', 'unknown', 'share-guide', NULL, NULL),
        ('2026-12-12 00:00:00', 'denver', 'unknown', 'smoke-test', NULL, NULL),
        ('2026-12-04T11:59:59Z', 'home', 'unknown', 'old', NULL, NULL)`;
    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged, maps, spotStart, spotSaved) VALUES
        (${now}, 'spot', 'direct', 'smoke-test', ${now}, NULL, ${now}, ${now}),
        (${now}, 'spot', 'social', 'post', ${now}, ${now}, ${now}, NULL),
        (${now}, 'spot', 'direct', 'smoke', ${now}, ${now}, ${now}, ${now})`;
    await prisma.$executeRaw`
      INSERT INTO User VALUES
        ('returning'), ('recent'), ('earlier'), ('owner'), ('inactive'), ('deleted'), ('other'),
        (${siteConfig.adminUserIds[0]}), (${siteConfig.adminUserIds[1]})`;
    await prisma.$executeRaw`
      INSERT INTO Account VALUES
        ('a1', 'returning', 'google', 'one'), ('a2', 'returning', 'google', 'two'),
        ('a3', 'recent', 'google', 'three'), ('a4', 'earlier', 'other', 'four'),
        ('a5', 'owner', 'google', 'five'), ('a6', 'inactive', 'google', 'six'), ('a7', 'deleted', 'google', 'seven'),
        ('a8', ${siteConfig.adminUserIds[0]}, 'google', 'admin')`;
    await prisma.$executeRaw`INSERT INTO Spot (userId) VALUES ('returning'), ('owner'), ('owner'), ('other')`;
    await prisma.$executeRaw`
      INSERT INTO Wing VALUES
        ('returning', '2023-01-01 00:00:00'), ('returning', ${now}),
        ('recent', ${weekAgo}), ('recent', '2027-01-01T10:00:00Z'),
        ('earlier', '2026-12-12 00:00:00'), ('earlier', '2027-01-01T10:00:00Z'),
        ('deleted', '2023-01-01 00:00:00'),
        (${siteConfig.adminUserIds[0]}, ${now}), (${siteConfig.adminUserIds[1]}, ${now})`;
    const beforeDeletion = await growthReport(prisma, 7, now);
    expect(beforeDeletion.allTimeAccounts).toEqual({
      googleLinked: 5, rated: 3, spotOnly: 1, neither: 1, unlinked: 2, unlinkedRated: 1,
    });
    await prisma.$executeRaw`DELETE FROM Wing WHERE userId = 'deleted'`;

    const week = await growthReport(prisma, 7, now);
    expect(week.allTimeAccounts).toEqual({
      googleLinked: 5, rated: 2, spotOnly: 1, neither: 2, unlinked: 2, unlinkedRated: 1,
    });
    expect(week.accountYears).toEqual([
      { year: null, googleLinked: 5, rated: 2, spotOnly: 1, neither: 2 },
    ]);
    expect(week).toMatchObject({
      totals: {
        visits: 9, engaged: 4, maps: 3, shares: 2, started: 2, form: 2, photo: 2, saved: 2,
        spotStart: 2, spotSaved: 1,
      },
      sharedLinkVisits: 1, newReviewers: 1,
      placements: [
        {
          campaign: "smoke-test",
          counts: {
            visits: 4, engaged: 3, maps: 2, shares: 2, started: 2, form: 2, photo: 2, saved: 2,
            spotStart: 1, spotSaved: 1,
          },
          sources: [
            { landing: "denver", source: "reddit", counts: { visits: 2, shares: 1, saved: 1, spotStart: 0, spotSaved: 0 } },
            { landing: "denver", source: "direct", counts: { visits: 1, maps: 1, saved: 1 } },
            { landing: "spot", source: "direct", counts: {
              visits: 1, engaged: 1, maps: 0, started: 0, form: 0, photo: 0, saved: 0, spotStart: 1, spotSaved: 1,
            } },
          ],
        },
        { campaign: "post", counts: { visits: 1, engaged: 1, spotStart: 1, spotSaved: 0 } },
        { campaign: "flyer", counts: { visits: 2, engaged: 0 } },
      ],
    });
    expect(week.otherTraffic.map(entry => entry.campaign).sort()).toEqual(["share-spot", "untagged"]);
    expect(week.otherTraffic.find(entry => entry.campaign === "share-spot")?.counts.shares).toBe(0);
    const month = await growthReport(prisma, 28, now);
    expect(month.allTimeAccounts).toEqual(week.allTimeAccounts);
    expect(month).toMatchObject({
      totals: { visits: 11, shares: 2, spotStart: 2, spotSaved: 1 }, sharedLinkVisits: 2, newReviewers: 2,
    });
    expect(month.placements[0]?.counts.visits).toBe(5);
    expect(month.placements[0]?.sources).toContainEqual(expect.objectContaining({ source: "unknown" }));
    expect(month.otherTraffic.map(entry => entry.campaign).sort()).toEqual(["share-guide", "share-spot", "untagged"]);
  } finally {
    await prisma.$disconnect();
  }
});

test("untagged timing groups consecutive starts across midnight and sources within the report period", async () => {
  const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: ":memory:" }) });
  const now = Date.parse("2027-01-01T00:01:00Z");
  const weekAgo = now - 7 * 86_400_000;
  const monthAgo = now - 28 * 86_400_000;
  try {
    await createTables(prisma);
    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged) VALUES
        (${monthAgo - 1000}, 'home', 'direct', 'untagged', NULL),
        (${monthAgo}, 'home', 'direct', 'untagged', NULL),
        (${weekAgo - 1000}, 'home', 'direct', 'untagged', NULL),
        (${weekAgo}, 'home', 'direct', 'untagged', NULL),
        (${weekAgo + 1000}, 'home', 'direct', 'untagged', ${now}),
        (${now + 1000}, 'home', 'direct', 'untagged', NULL),
        (${now}, 'home', 'direct', 'untagged', NULL),
        (${now - 90_000}, 'spot', 'direct', 'share-spot', ${now}),
        (${now - 90_000}, 'spot', 'direct', 'flyer', NULL)`;
    expect((await growthReport(prisma, 7, now)).untaggedTiming).toEqual({
      visits: 3, clusteredVisits: 0, clusteredUnengaged: 0, clusters: 0, largestCluster: 0,
    });

    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged) VALUES
        ('2027-01-01 00:00:00', 'spot', 'google', 'untagged', ${now}),
        (${now - 180_001}, 'home', 'direct', 'untagged', NULL),
        ('2026-12-31T23:59:00Z', 'denver', 'reddit', 'untagged', NULL),
        ('2026-12-31T23:57:59.999Z', 'spot', 'direct', 'untagged', ${now}),
        (${now - 240_001}, 'home', 'direct', 'untagged', NULL),
        (${now - 300_001}, 'home', 'direct', 'untagged', NULL)`;
    const week = await growthReport(prisma, 7, now);
    expect(week.untaggedTiming).toEqual({
      visits: 9, clusteredVisits: 7, clusteredUnengaged: 5, clusters: 2, largestCluster: 4,
    });
    expect(week.totals).toMatchObject({ visits: 11, engaged: 4 });
    expect(week.otherTraffic.find(row => row.campaign === "untagged")?.counts).toMatchObject({ visits: 9, engaged: 3 });
    expect((await growthReport(prisma, 28, now)).untaggedTiming).toEqual({
      visits: 11, clusteredVisits: 10, clusteredUnengaged: 7, clusters: 3, largestCluster: 4,
    });
  } finally {
    await prisma.$disconnect();
  }
});

test("account years count each linked user once and keep uncertain dates unknown", async () => {
  const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: ":memory:" }) });
  const launch = Date.parse("2022-10-16T18:00:00Z");
  const created = Date.parse("2025-01-01T00:00:00Z");
  const now = Date.parse("2027-01-01T00:00:00Z");
  let sequence = 0;
  const cuid = (ms: number) => "c" + ms.toString(36) + (++sequence).toString(36).padStart(16, "0");
  async function link(userId: string, ...accounts: string[]) {
    await prisma.$executeRaw`INSERT INTO User VALUES (${userId})`;
    for (const id of accounts) {
      await prisma.$executeRaw`INSERT INTO Account VALUES (${id}, ${userId}, 'google', ${id})`;
    }
  }

  try {
    await createTables(prisma);
    const reviewer = cuid(launch);
    await link(reviewer, cuid(created), cuid(launch));
    await prisma.$executeRaw`INSERT INTO Spot VALUES (${reviewer}, ${launch})`;
    await prisma.$executeRaw`INSERT INTO Wing VALUES (${reviewer}, '2026-01-01T00:00:00Z')`;

    const owner = cuid(created);
    await link(owner, cuid(created));
    await prisma.$executeRaw`INSERT INTO Account VALUES (${cuid(launch)}, ${owner}, 'other', 'other')`;
    await prisma.$executeRaw`INSERT INTO Spot VALUES (${owner}, '2024-12-31T23:59:00Z')`;
    await link(cuid(now + 240_000), cuid(now + 300_000));

    const signedUp = created + 501;
    const priorSpot = cuid(signedUp);
    const priorRating = cuid(signedUp + 30_000);
    await link(priorSpot, cuid(signedUp));
    await link(priorRating, cuid(signedUp + 60_000));
    await prisma.$executeRaw`INSERT INTO Spot VALUES (${priorSpot}, ${now}), (${priorSpot}, ${signedUp - 60_001})`;
    await prisma.$executeRaw`INSERT INTO Wing VALUES (${priorRating}, '2025-01-01T00:00:00.500Z'), (${priorRating}, ${now})`;

    await link(cuid(created - 1), cuid(created));
    await link(cuid(created), cuid(created + 60_001));
    await link(cuid(launch - 1), cuid(launch));
    await link(cuid(now + 300_000), cuid(now + 300_001));
    await link(cuid(created).slice(0, -1), cuid(created));
    await link(cuid(created), cuid(created).slice(0, -1) + "A");

    const { accountYears, allTimeAccounts } = await growthReport(prisma, 7, now);
    expect(accountYears).toEqual([
      { year: 2022, googleLinked: 1, rated: 1, spotOnly: 0, neither: 0 },
      { year: 2023, googleLinked: 0, rated: 0, spotOnly: 0, neither: 0 },
      { year: 2024, googleLinked: 0, rated: 0, spotOnly: 0, neither: 0 },
      { year: 2025, googleLinked: 1, rated: 0, spotOnly: 1, neither: 0 },
      { year: 2026, googleLinked: 0, rated: 0, spotOnly: 0, neither: 0 },
      { year: 2027, googleLinked: 1, rated: 0, spotOnly: 0, neither: 1 },
      { year: null, googleLinked: 8, rated: 1, spotOnly: 1, neither: 6 },
    ]);
    for (const key of ["googleLinked", "rated", "spotOnly", "neither"] as const) {
      expect(accountYears.reduce((sum, row) => sum + row[key], 0)).toBe(allTimeAccounts[key]);
    }
    expect((await growthReport(prisma, 28, now)).accountYears).toEqual(accountYears);
  } finally {
    await prisma.$disconnect();
  }
});
