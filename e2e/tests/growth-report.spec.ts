import { expect, test } from "@playwright/test";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@prisma/client";
import { growthReport } from "../../src/server/growthReport";
import { siteConfig } from "../../src/siteConfig";

test("the report separates shared links from handoffs and dates each reviewer by their first rating", async () => {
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
    const empty = await growthReport(prisma, 7, now);
    expect(empty.totals.visits).toBe(0);
    expect(empty.groups).toEqual([]);

    await prisma.$executeRaw`
      INSERT INTO GuideVisit (createdAt, landing, source, campaign, engaged, share) VALUES
        (${weekAgo}, 'denver', 'reddit', 'smoke-test', ${now}, ${now}),
        ('2027-01-01 11:30:00', 'denver', 'reddit', 'smoke-test', NULL, NULL),
        ('2027-01-01T10:00:00Z', 'denver', 'direct', 'smoke-test', NULL, NULL),
        (${now}, 'spot', 'direct', 'smoke-test', NULL, NULL),
        (${now}, 'spot', 'direct', 'share-spot', NULL, NULL),
        (${now}, 'spot', 'direct', 'smoke', NULL, NULL),
        ('2026-12-25 11:59:59', 'denver', 'unknown', 'share-guide', NULL, NULL),
        ('2026-12-04T11:59:59Z', 'home', 'unknown', 'old', NULL, NULL)`;
    await prisma.$executeRaw`
      INSERT INTO Wing VALUES
        ('returning', '2023-01-01 00:00:00'), ('returning', ${now}),
        ('recent', ${weekAgo}), ('recent', '2027-01-01T10:00:00Z'),
        ('earlier', '2026-12-12 00:00:00'), ('earlier', '2027-01-01T10:00:00Z'),
        (${siteConfig.adminUserIds[0]}, ${now})`;

    const week = await growthReport(prisma, 7, now);
    expect(week).toMatchObject({
      totals: { visits: 5, engaged: 1, shares: 1 }, sharedLinkVisits: 1, newReviewers: 1,
    });
    expect(week.groups).toHaveLength(4);
    expect(week.groups[0]).toMatchObject({
      landing: "denver", source: "reddit", campaign: "smoke-test", counts: { visits: 2, shares: 1 },
    });
    expect(week.groups.find(group => group.campaign === "share-spot")?.counts.shares).toBe(0);
    const month = await growthReport(prisma, 28, now);
    expect(month).toMatchObject({
      totals: { visits: 6, shares: 1 }, sharedLinkVisits: 2, newReviewers: 2,
    });
  } finally {
    await prisma.$disconnect();
  }
});
