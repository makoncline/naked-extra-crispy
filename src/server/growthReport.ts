import { Prisma, type PrismaClient } from "@prisma/client";
import { siteConfig } from "../siteConfig";

const emptyCounts = {
  visits: 0, engaged: 0, maps: 0, shares: 0,
  started: 0, form: 0, photo: 0, saved: 0,
};
export type Counts = typeof emptyCounts;
type Group = { landing: string; source: string; campaign: string } & Record<keyof Counts, bigint>;
type AccountCounts = {
  googleLinked: bigint;
  rated: bigint;
  spotOnly: bigint;
  neither: bigint;
  unlinked: bigint;
  unlinkedRated: bigint;
};
export type Campaign = {
  campaign: string;
  counts: Counts;
  sources: { landing: string; source: string; counts: Counts }[];
};

// SQLite holds both millisecond timestamps and text dates from different writers.
const createdSeconds = Prisma.sql`CASE typeof(createdAt)
  WHEN 'integer' THEN createdAt / 1000 ELSE unixepoch(createdAt) END`;

export async function growthReport(prisma: PrismaClient, days: 7 | 28, now = Date.now()) {
  const end = Math.floor(now / 1000);
  const start = end - days * 86_400;
  const [rows, reviewers, accounts] = await Promise.all([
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
    prisma.$queryRaw<AccountCounts[]>`
      WITH users AS MATERIALIZED (
        SELECT EXISTS (SELECT 1 FROM Account WHERE userId = u.id AND provider = 'google') AS linked,
               EXISTS (SELECT 1 FROM Wing WHERE userId = u.id) AS rated,
               EXISTS (SELECT 1 FROM Spot WHERE userId = u.id) AS hasSpot
        FROM User u
        WHERE u.id NOT IN (${Prisma.join(siteConfig.adminUserIds)})
      )
      SELECT count(*) FILTER (WHERE linked) AS googleLinked,
             count(*) FILTER (WHERE linked AND rated) AS rated,
             count(*) FILTER (WHERE linked AND NOT rated AND hasSpot) AS spotOnly,
             count(*) FILTER (WHERE linked AND NOT rated AND NOT hasSpot) AS neither,
             count(*) FILTER (WHERE NOT linked) AS unlinked,
             count(*) FILTER (WHERE NOT linked AND rated) AS unlinkedRated
      FROM users`,
  ]);

  const totals = { ...emptyCounts };
  const campaigns = new Map<string, Campaign>();
  for (const row of rows) {
    const { landing, source, campaign } = row;
    let entry = campaigns.get(campaign);
    if (!entry) {
      entry = { campaign, counts: { ...emptyCounts }, sources: [] };
      campaigns.set(campaign, entry);
    }
    const counts = { ...emptyCounts };
    for (const key of Object.keys(counts) as (keyof Counts)[]) {
      counts[key] = Number(row[key]);
      entry.counts[key] += counts[key];
      totals[key] += counts[key];
    }
    entry.sources.push({ landing, source, counts });
  }

  const placements: Campaign[] = [];
  const otherTraffic: Campaign[] = [];
  let sharedLinkVisits = 0;
  for (const entry of campaigns.values()) {
    const shared = entry.campaign === "share-guide" || entry.campaign === "share-spot";
    if (shared) sharedLinkVisits += entry.counts.visits;
    if (shared || entry.campaign === "untagged") otherTraffic.push(entry);
    else placements.push(entry);
  }
  placements.sort((a, b) =>
    b.counts.engaged - a.counts.engaged || b.counts.maps - a.counts.maps ||
    b.counts.visits - a.counts.visits || a.campaign.localeCompare(b.campaign)
  );
  const account = accounts[0]!;
  const allTimeAccounts = {
    googleLinked: Number(account.googleLinked),
    rated: Number(account.rated),
    spotOnly: Number(account.spotOnly),
    neither: Number(account.neither),
    unlinked: Number(account.unlinked),
    unlinkedRated: Number(account.unlinkedRated),
  };
  return { days, placements, otherTraffic, totals, sharedLinkVisits, newReviewers: Number(reviewers[0]!.total), allTimeAccounts };
}
