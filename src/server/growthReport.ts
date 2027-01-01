import { Prisma, type PrismaClient } from "@prisma/client";
import { siteConfig } from "../siteConfig";

const emptyCounts = {
  visits: 0, engaged: 0, maps: 0, shares: 0,
  started: 0, form: 0, photo: 0, saved: 0,
  spotStart: 0, spotSaved: 0,
};
export type Counts = typeof emptyCounts;
type Group = { landing: string; source: string; campaign: string } & Record<keyof Counts, bigint>;
type AccountActivity = {
  userId: string;
  googleId: string | null;
  firstWing: bigint | null;
  firstSpot: bigint | null;
};
const emptyLinked = { googleLinked: 0, rated: 0, spotOnly: 0, neither: 0 };
type AccountYear = { year: number | null } & typeof emptyLinked;
export type Campaign = {
  campaign: string;
  counts: Counts;
  sources: { landing: string; source: string; counts: Counts }[];
};

// SQLite holds both millisecond timestamps and text dates from different writers.
const createdSeconds = Prisma.sql`CASE typeof(createdAt)
  WHEN 'integer' THEN createdAt / 1000 ELSE unixepoch(createdAt) END`;
const createdMilliseconds = Prisma.sql`CASE typeof(createdAt)
  WHEN 'integer' THEN createdAt ELSE round(unixepoch(createdAt, 'subsec') * 1000) END`;

const googleSignInStart = Date.parse("2022-10-16T18:00:00Z");
const firstYear = new Date(googleSignInStart).getUTCFullYear();

function cuidTime(id: string, now: number) {
  if (!/^c[0-9a-z]{24}$/.test(id)) return null;
  const time = parseInt(id.slice(1, 9), 36);
  return time >= googleSignInStart && time <= now + 5 * 60_000 ? time : null;
}

function estimatedYear({ userId, googleId, firstWing, firstSpot }: AccountActivity, now: number) {
  const userTime = cuidTime(userId, now);
  const linkTime = cuidTime(googleId ?? "", now);
  if (userTime === null || linkTime === null || Math.abs(userTime - linkTime) > 60_000) return null;
  const year = new Date(userTime).getUTCFullYear();
  if (year !== new Date(linkTime).getUTCFullYear()) return null;
  const earliest = Math.max(userTime, linkTime) - 60_000;
  if (firstWing !== null && Number(firstWing) < earliest) return null;
  if (firstSpot !== null && Number(firstSpot) < earliest) return null;
  return year;
}

function accountSummary(accounts: AccountActivity[], now: number) {
  const allTimeAccounts = { ...emptyLinked, unlinked: 0, unlinkedRated: 0 };
  const accountYears: AccountYear[] = [];
  const currentYear = new Date(now).getUTCFullYear();
  for (let year = firstYear; year <= currentYear; year++) {
    accountYears.push({ year, ...emptyLinked });
  }
  const unknown = { year: null, ...emptyLinked };
  for (const account of accounts) {
    const rated = account.firstWing !== null;
    if (account.googleId === null) {
      allTimeAccounts.unlinked++;
      if (rated) allTimeAccounts.unlinkedRated++;
      continue;
    }
    const year = estimatedYear(account, now);
    const row = year === null ? unknown : accountYears[year - firstYear] ?? unknown;
    const activity = rated ? "rated" : account.firstSpot !== null ? "spotOnly" : "neither";
    allTimeAccounts.googleLinked++;
    allTimeAccounts[activity]++;
    row.googleLinked++;
    row[activity]++;
  }
  if (unknown.googleLinked === allTimeAccounts.googleLinked) accountYears.length = 0;
  if (unknown.googleLinked > 0) accountYears.push(unknown);
  return { allTimeAccounts, accountYears };
}

type VisitStart = { startedAt: bigint; unengaged: bigint };

function timingSummary(starts: VisitStart[], counts: Counts) {
  // A new arrival or action can land between the two reads. Omit timing if the totals changed.
  if (starts.length !== counts.visits ||
      starts.reduce((n, row) => n + Number(row.unengaged), 0) !== counts.visits - counts.engaged) return null;
  const timing = { visits: starts.length, clusteredVisits: 0, clusteredUnengaged: 0, clusters: 0, largestCluster: 0 };
  let size = 0;
  let unengaged = 0;
  for (const [index, start] of starts.entries()) {
    size++;
    unengaged += Number(start.unengaged);
    const next = starts[index + 1];
    if (next && Number(next.startedAt) - Number(start.startedAt) <= 60_000) continue;

    if (size >= 3) {
      timing.clusters++;
      timing.clusteredVisits += size;
      timing.clusteredUnengaged += unengaged;
      timing.largestCluster = Math.max(timing.largestCluster, size);
    }
    size = 0;
    unengaged = 0;
  }
  return timing;
}

export async function growthReport(prisma: PrismaClient, days: 7 | 28, now = Date.now()) {
  const end = Math.floor(now / 1000);
  const start = end - days * 86_400;
  const inPeriod = Prisma.sql`${createdSeconds} BETWEEN ${start} AND ${end}`;
  const [rows, starts, reviewers, accounts] = await Promise.all([
    prisma.$queryRaw<Group[]>`
      SELECT landing, source, campaign,
             count(*) AS visits, count(engaged) AS engaged, count(maps) AS maps, count(share) AS shares,
             count(ratingStart) AS started, count(formView) AS form, count(photo) AS photo, count(saved) AS saved,
             count(spotStart) AS spotStart, count(spotSaved) AS spotSaved
      FROM GuideVisit
      WHERE campaign <> 'smoke' AND ${inPeriod}
      GROUP BY landing, source, campaign
      ORDER BY visits DESC, landing, source, campaign`,
    prisma.$queryRaw<VisitStart[]>`
      SELECT CAST(${createdMilliseconds} AS INTEGER) AS startedAt, engaged IS NULL AS unengaged
      FROM GuideVisit
      WHERE campaign = 'untagged' AND ${inPeriod}
      ORDER BY startedAt`,
    prisma.$queryRaw<{ total: bigint }[]>`
      SELECT count(*) AS total FROM (
        SELECT userId FROM Wing
        WHERE userId NOT IN (${Prisma.join(siteConfig.adminUserIds)})
        GROUP BY userId
        HAVING min(${createdSeconds}) BETWEEN ${start} AND ${end}
      )`,
    // Fixed-width CUID v1 timestamps sort in creation order.
    prisma.$queryRaw<AccountActivity[]>`
      SELECT u.id AS userId, a.googleId, w.firstWing, s.firstSpot
      FROM User u
      LEFT JOIN (
        SELECT userId, min(coalesce(id, '')) AS googleId FROM Account
        WHERE provider = 'google' GROUP BY userId
      ) a ON a.userId = u.id
      LEFT JOIN (
        SELECT userId, min(coalesce(${createdMilliseconds}, 0)) AS firstWing FROM Wing GROUP BY userId
      ) w ON w.userId = u.id
      LEFT JOIN (
        SELECT userId, min(coalesce(${createdMilliseconds}, 0)) AS firstSpot FROM Spot GROUP BY userId
      ) s ON s.userId = u.id
      WHERE u.id NOT IN (${Prisma.join(siteConfig.adminUserIds)})`,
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
  return {
    days, placements, otherTraffic, totals, sharedLinkVisits, newReviewers: Number(reviewers[0]!.total),
    untaggedTiming: timingSummary(starts, campaigns.get("untagged")?.counts ?? emptyCounts),
    ...accountSummary(accounts, now),
  };
}
