import { Prisma, type PrismaClient } from "@prisma/client";
import { siteConfig } from "../siteConfig";

const emptyCounts = {
  visits: 0, engaged: 0, maps: 0, shares: 0,
  started: 0, form: 0, photo: 0, saved: 0,
};
export type Counts = typeof emptyCounts;
type Group = { landing: string; source: string; campaign: string } & Record<keyof Counts, bigint>;

// SQLite holds both millisecond timestamps and text dates from different writers.
const createdSeconds = Prisma.sql`CASE typeof(createdAt)
  WHEN 'integer' THEN createdAt / 1000 ELSE unixepoch(createdAt) END`;

export async function growthReport(prisma: PrismaClient, days: 7 | 28, now = Date.now()) {
  const end = Math.floor(now / 1000);
  const start = end - days * 86_400;
  const [rows, reviewers] = await Promise.all([
    prisma.$queryRaw<Group[]>`
      SELECT landing, source, campaign,
             count(*) AS visits, count(engaged) AS engaged, count(maps) AS maps, count(share) AS shares,
             count(ratingStart) AS started, count(formView) AS form, count(photo) AS photo, count(saved) AS saved
      FROM GuideVisit
      WHERE campaign <> 'smoke' AND ${createdSeconds} BETWEEN ${start} AND ${end}
      GROUP BY landing, source, campaign
      ORDER BY visits DESC, landing, source, campaign`,
    prisma.$queryRaw<{ total: bigint }[]>`
      SELECT count(*) AS total FROM (
        SELECT userId FROM Wing
        WHERE userId NOT IN (${Prisma.join(siteConfig.adminUserIds)})
        GROUP BY userId
        HAVING min(${createdSeconds}) BETWEEN ${start} AND ${end}
      )`,
  ]);

  const totals = { ...emptyCounts };
  let sharedLinkVisits = 0;
  const groups = rows.map((row) => {
    const counts = { ...emptyCounts };
    for (const key of Object.keys(counts) as (keyof Counts)[]) {
      counts[key] = Number(row[key]);
      totals[key] += counts[key];
    }
    const { landing, source, campaign } = row;
    if (campaign === "share-guide" || campaign === "share-spot") sharedLinkVisits += counts.visits;
    return { landing, source, campaign, counts };
  });
  return { days, groups, totals, sharedLinkVisits, newReviewers: Number(reviewers[0]!.total) };
}
