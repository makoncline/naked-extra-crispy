import { expect, test } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { growthReport } from "../../src/server/growthReport";
import { siteConfig } from "../../src/siteConfig";

test("the report combines placements, separates shared links and dates each reviewer by their first rating", async () => {
  const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: ":memory:" }) });
  const now = Date.parse("2027-01-01T12:00:00Z");
  const weekAgo = now - 7 * 86_400_000;
  try {
    await prisma.$executeRaw`CREATE TABLE GuideVisit (
      createdAt DATETIME, landing TEXT, source TEXT, campaign TEXT,
      engaged DATETIME, maps DATETIME, share DATETIME, ratingStart DATETIME,
      formView DATETIME, photo DATETIME, saved DATETIME
    )`;
    await prisma.$executeRaw`CREATE TABLE Wing (userId TEXT, createdAt DATETIME)`;
    await prisma.$executeRaw`CREATE TABLE User (id TEXT PRIMARY KEY)`;
    await prisma.$executeRaw`CREATE TABLE Account (userId TEXT, provider TEXT, providerAccountId TEXT)`;
    await prisma.$executeRaw`CREATE TABLE Spot (userId TEXT)`;
    const empty = await growthReport(prisma, 7, now);
    expect(empty.totals.visits).toBe(0);
    expect(empty.placements).toEqual([]);
    expect(empty.otherTraffic).toEqual([]);
    expect(empty.allTimeAccounts).toEqual({
      googleLinked: 0, rated: 0, spotOnly: 0, neither: 0, unlinked: 0, unlinkedRated: 0,
    });

    await prisma.$executeRaw`
      INSERT INTO GuideVisit VALUES
        (${weekAgo}, 'denver', 'reddit', 'smoke-test', ${now}, ${now}, ${now}, ${now}, ${now}, ${now}, ${now}),
        ('2027-01-01T10:00:00Z', 'denver', 'direct', 'smoke-test', ${now}, ${now}, ${now}, ${now}, ${now}, ${now}, ${now})`;
    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged, maps) VALUES
        ('2027-01-01 11:30:00', 'denver', 'reddit', 'smoke-test', NULL, NULL),
        (${now}, 'spot', 'direct', 'smoke-test', ${now}, NULL),
        (${now}, 'home', 'direct', 'flyer', NULL, NULL),
        (${now}, 'home', 'direct', 'flyer', NULL, NULL),
        (${now}, 'spot', 'social', 'post', ${now}, ${now}),
        (${now}, 'home', 'google', 'untagged', NULL, NULL),
        (${now}, 'spot', 'direct', 'share-spot', NULL, NULL),
        (${now}, 'spot', 'direct', 'smoke', ${now}, ${now}),
        ('2026-12-25 11:59:59', 'denver', 'unknown', 'share-guide', NULL, NULL),
        ('2026-12-12 00:00:00', 'denver', 'unknown', 'smoke-test', NULL, NULL),
        ('2026-12-04T11:59:59Z', 'home', 'unknown', 'old', NULL, NULL)`;
    await prisma.$executeRaw`
      INSERT INTO User VALUES
        ('returning'), ('recent'), ('earlier'), ('owner'), ('inactive'), ('deleted'), ('other'),
        (${siteConfig.adminUserIds[0]}), (${siteConfig.adminUserIds[1]})`;
    await prisma.$executeRaw`
      INSERT INTO Account VALUES
        ('returning', 'google', 'one'), ('returning', 'google', 'two'),
        ('recent', 'google', 'three'), ('earlier', 'other', 'four'),
        ('owner', 'google', 'five'), ('inactive', 'google', 'six'), ('deleted', 'google', 'seven'),
        (${siteConfig.adminUserIds[0]}, 'google', 'admin')`;
    await prisma.$executeRaw`INSERT INTO Spot VALUES ('returning'), ('owner'), ('owner'), ('other')`;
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
    expect(week).toMatchObject({
      totals: { visits: 9, engaged: 4, maps: 3, shares: 2, started: 2, form: 2, photo: 2, saved: 2 },
      sharedLinkVisits: 1, newReviewers: 1,
      placements: [
        {
          campaign: "smoke-test",
          counts: { visits: 4, engaged: 3, maps: 2, shares: 2, started: 2, form: 2, photo: 2, saved: 2 },
          sources: [
            { landing: "denver", source: "reddit", counts: { visits: 2, shares: 1, saved: 1 } },
            { landing: "denver", source: "direct", counts: { visits: 1, maps: 1, saved: 1 } },
            { landing: "spot", source: "direct", counts: { visits: 1, engaged: 1, maps: 0 } },
          ],
        },
        { campaign: "post", counts: { visits: 1, engaged: 1 } },
        { campaign: "flyer", counts: { visits: 2, engaged: 0 } },
      ],
    });
    expect(week.otherTraffic.map(entry => entry.campaign).sort()).toEqual(["share-spot", "untagged"]);
    expect(week.otherTraffic.find(entry => entry.campaign === "share-spot")?.counts.shares).toBe(0);
    const month = await growthReport(prisma, 28, now);
    expect(month.allTimeAccounts).toEqual(week.allTimeAccounts);
    expect(month).toMatchObject({
      totals: { visits: 11, shares: 2 }, sharedLinkVisits: 2, newReviewers: 2,
    });
    expect(month.placements[0]?.counts.visits).toBe(5);
    expect(month.placements[0]?.sources).toContainEqual(expect.objectContaining({ source: "unknown" }));
    expect(month.otherTraffic.map(entry => entry.campaign).sort()).toEqual(["share-guide", "share-spot", "untagged"]);
  } finally {
    await prisma.$disconnect();
  }
});
