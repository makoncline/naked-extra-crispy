import type { GetServerSidePropsContext, InferGetServerSidePropsType } from "next";
import Link from "next/link";
import { NextSeo } from "@/components/Seo";
import { Layout } from "@/components/Layout";
import { getServerAuthSession } from "@/server/common/get-server-auth-session";
import { prisma } from "@/server/db/client";
import { growthReport, type Campaign, type Counts } from "@/server/growthReport";
import { siteConfig } from "@/siteConfig";

export async function getServerSideProps({ req, res, query }: GetServerSidePropsContext) {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.VERCEL_ENV === "preview") return { notFound: true } as const;
  const session = await getServerAuthSession({ req, res });
  if (!siteConfig.adminUserIds.includes(session?.user?.id ?? "")) {
    return { notFound: true } as const;
  }
  return { props: await growthReport(prisma, query.days === "28" ? 28 : 7) };
}

const discovery = ["visits", "engaged", "maps", "shares"] as const;
const ratings = ["started", "form", "photo", "saved"] as const;
const restaurants = ["spotStart", "spotSaved"] as const;
const allSteps = [...discovery, ...ratings, ...restaurants];
const labels = {
  visits: "Visits", engaged: "Engaged", maps: "Maps", shares: "Shares",
  started: "Started", form: "Signed-in form", photo: "Photo uploaded", saved: "Saved",
  spotStart: "Add spot opened", spotSaved: "New spot saved",
};

function Metrics({ counts, steps, compact = false }: {
  counts: Counts;
  steps: readonly (keyof Counts)[];
  compact?: boolean;
}) {
  const restaurantLayout = compact ? "col-span-2 items-center justify-center gap-2 md:col-span-4" : "col-span-2 flex-col";
  return (
    <dl className={`grid grid-cols-4 gap-y-3 text-center tabular-nums ${compact ? "md:grid-cols-8" : ""}`}>
      {steps.map((step) => (
        <div key={step} className={`flex px-0.5 ${step === "spotStart" || step === "spotSaved" ? restaurantLayout : "flex-col"}`}>
          <dt className="text-sm leading-tight font-semibold text-balance">{labels[step]}</dt>
          <dd className={compact ? "order-first text-xl font-bold" : "order-first font-[family-name:var(--display)] text-4xl"}>
            {counts[step]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function reportLabel(value: string) {
  if (value === "addSpot") return "Add a spot";
  if (value === "nyc") return "NYC";
  if (value === "ai") return "AI";
  if (value === "duckduckgo") return "DuckDuckGo";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function CampaignRow({ entry, firstTest = false }: { entry: Campaign; firstTest?: boolean }) {
  const { campaign, counts, sources } = entry;
  const percent = (count: number) => Math.round(100 * count / counts.visits);
  return (
    <article className="space-y-3 border-t-2 py-4 text-sm">
      <h3 className="text-base font-bold wrap-anywhere">{campaign}</h3>
      {sources.length === 1 && (
        <p>{reportLabel(sources[0]!.landing)} · {reportLabel(sources[0]!.source)}</p>
      )}
      <Metrics counts={counts} steps={allSteps} compact />
      {firstTest && (
        <p className="font-semibold">
          First test · {counts.engaged < 5 ? `${counts.engaged} of 5 engaged visits` : "Goal of 5 engaged visits met"}
        </p>
      )}
      {counts.visits >= 30 && (
        <p>{percent(counts.engaged)}% engaged · {percent(counts.maps)}% clicked Maps</p>
      )}
      {sources.length > 1 && (
        <details>
          <summary className="cursor-pointer py-2 font-bold">Landing page and source ({sources.length})</summary>
          {sources.map(({ landing, source, counts }) => (
            <div key={`${landing}/${source}`} className="border-t py-2">
              <h4 className="mb-1 font-semibold">{reportLabel(landing)} · {reportLabel(source)}</h4>
              <Metrics counts={counts} steps={allSteps} compact />
            </div>
          ))}
        </details>
      )}
    </article>
  );
}

type Report = InferGetServerSidePropsType<typeof getServerSideProps>;

function timingLabel(timing: NonNullable<Report["untaggedTiming"]>) {
  const { visits, clusteredVisits, clusteredUnengaged, clusters, largestCluster } = timing;
  if (visits < 3) return `${visits} untagged ${visits === 1 ? "visit" : "visits"} · Too few to check for groups.`;
  if (!clusters) return `0 of ${visits} untagged visits started in groups.`;
  return `${clusteredVisits} of ${visits} untagged visits started in ${clusters} ${clusters === 1 ? "group" : "groups"} · ` +
    `${clusteredUnengaged} of those had no recorded engagement · Largest group had ${largestCluster} visits`;
}

export default function Growth({
  days, placements, otherTraffic, untaggedTiming, totals, sharedLinkVisits, newReviewers, allTimeAccounts, accountYears,
}: Report) {
  const unknown = accountYears.find(row => row.year === null)?.googleLinked ?? 0;
  return (
    <Layout>
      <NextSeo title="Guide activity" noindex />
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1>Guide activity</h1>
        <nav aria-label="Report period" className="flex items-center gap-3 font-bold">
          {[7, 28].map((period) => (
            <Link
              key={period}
              href={`/growth?days=${period}`}
              aria-current={days === period ? "page" : undefined}
              className="rounded border-2 px-3 py-2 aria-[current=page]:bg-secondary"
            >
              Last {period} days
            </Link>
          ))}
        </nav>
      </header>

      {placements.length === 0 && (
        <p className="mt-4 border-l-4 border-(--hot) pl-3 text-sm font-semibold">
          {totals.visits === 0 ? "No visits started in this period." : "No visits from tagged placements in this period."}{" "}
          {days === 7 ? "Check the last 28 days." : "Check that each placement link has its own campaign tag."}
        </p>
      )}

      <div className="my-5 grid rounded-lg border-2 bg-card shadow-[3px_3px_var(--ink)] md:grid-cols-2">
        <section className="py-4">
          <h2 className="mb-3 px-4 font-[family-name:var(--display)] text-2xl uppercase">Dinner discovery</h2>
          <Metrics counts={totals} steps={discovery} />
          <p className="mt-3 flex items-center justify-between gap-2 px-4 text-sm">Visits with a shared link tag <strong className="text-lg">{sharedLinkVisits}</strong></p>
        </section>
        <section className="border-t-2 py-4 md:border-t-0 md:border-l-2">
          <h2 className="mb-3 px-4 font-[family-name:var(--display)] text-2xl uppercase">Rating attempts</h2>
          <Metrics counts={totals} steps={ratings} />
          <p className="mt-3 flex items-center justify-between gap-2 px-4 text-sm">First-time reviewers sitewide <strong className="text-lg">{newReviewers}</strong></p>
        </section>
        <section aria-labelledby="restaurants" className="grid items-center gap-y-3 border-t-2 py-4 md:col-span-2 md:grid-cols-2">
          <div className="px-4">
            <h2 id="restaurants" className="font-[family-name:var(--display)] text-2xl uppercase">Restaurants</h2>
            <p className="mt-1 text-sm">Tracking began Jan 1, 2027. We count each step once per session. Saves exclude redirects to existing spots. Earlier visits have no restaurant data.</p>
          </div>
          <Metrics counts={totals} steps={restaurants} />
        </section>
      </div>

      <section aria-labelledby="accounts" className="mb-3 space-y-2 text-sm">
        <h2 id="accounts" className="font-[family-name:var(--display)] text-xl uppercase">Google-linked accounts · All time</h2>
        <p>Sitewide, excluding admins. The selected period does not apply.</p>
        <dl className="grid grid-cols-2 gap-2 rounded-lg border-2 bg-card py-3 text-center font-semibold tabular-nums sm:grid-cols-4">
          {[
            ["Total", allTimeAccounts.googleLinked],
            ["With ratings", allTimeAccounts.rated],
            ["Spot only", allTimeAccounts.spotOnly],
            ["No spot or rating", allTimeAccounts.neither],
          ].map(([label, count]) => (
            <div key={label} className="flex flex-col">
              <dt>{label}</dt>
              <dd className="order-first text-xl font-bold">{count}</dd>
            </div>
          ))}
        </dl>
        {allTimeAccounts.googleLinked > 0 && (
          <details className="max-w-prose space-y-2">
            <summary className="cursor-pointer py-2 font-bold">Estimated year of account creation</summary>
            <p>We estimate the UTC year from the timestamps in the user ID and the first Google link ID. Unknown means the timestamps are missing, invalid or inconsistent with each other or with account activity.</p>
            {unknown * 10 <= allTimeAccounts.googleLinked ? (
              <>
                <table className="w-full text-right text-xs tabular-nums sm:text-sm">
                  <caption className="sr-only">Google-linked accounts by estimated year of creation</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="text-left">Year</th>
                      <th scope="col">Total</th>
                      <th scope="col">With ratings</th>
                      <th scope="col">Spot only</th>
                      <th scope="col">Neither</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountYears.map(row => (
                      <tr key={row.year ?? "unknown"} className="border-t">
                        <th scope="row" className="py-1 text-left">{row.year ?? "Unknown"}</th>
                        <td>{row.googleLinked}</td>
                        <td>{row.rated}</td>
                        <td>{row.spotOnly}</td>
                        <td>{row.neither}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>2022 starts in October. The current year is partial. Counts include spots and ratings added in later years. Older accounts had more time to contribute.</p>
              </>
            ) : (
              <p>Unknown year for {unknown} of {allTimeAccounts.googleLinked} accounts. Too few accounts have a reliable year to show the table.</p>
            )}
            <p>We cannot tell why someone signed in or whether they deleted a rating.</p>
          </details>
        )}
        {allTimeAccounts.unlinked > 0 && (
          <p>Accounts without a Google link · {allTimeAccounts.unlinked} total · {allTimeAccounts.unlinkedRated} with ratings</p>
        )}
      </section>

      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-bold">How to read the counts</summary>
        <div className="grid max-w-prose gap-2">
          <p>A visit is one session that started in this period. Each action counts once per session. We exclude signed-in admins and the exact campaign tag <code>smoke</code>.</p>
          <p>Each tag combines all landing pages and sources. Direct includes visits from apps that hide the referral source. Older visits have an unknown source and lack engagement and share data.</p>
          <p>Engaged means someone chose a spot, guide, review or map, or took another tracked action after landing. We do not count a visit as engaged if someone only views more photos or returns to Spots, Ratings or Home. Google Maps and directions show intent only.</p>
          <p>We group 3 or more untagged visits when each starts within 60 seconds of the previous start. Groups show timing only. Several people can arrive together. One person opening several tabs or an automated service can also produce a group.</p>
          <p>Shares count successful handoffs to a share app or link copies. We cannot tell how many people received a link. Visits tagged <code>share-guide</code> or <code>share-spot</code> count separately.</p>
          <p>Started includes visits that stopped at sign-in. The form requires sign-in. We count first-time reviewers by each non-admin account’s earliest remaining rating across the site.</p>
          <p>All-time counts include each existing non-admin account once. We estimate creation years only for Google-linked accounts. The 7-day and 28-day filters apply only to visits and first-time reviewers.</p>
          <p>Deleted ratings do not count. <strong>With ratings</strong> includes accounts that also added a spot. <strong>Spot only</strong> means the account added a spot and has no remaining ratings.</p>
        </div>
      </details>

      {placements.length > 0 && (
        <section className="mt-5">
          <h2 className="font-[family-name:var(--display)] text-xl uppercase">Tagged placements</h2>
          <p className="mb-3 text-sm">Sorted by engaged visits. Compare counts until each tag has 30 visits. Treat percentages as rough estimates.</p>
          {placements.map((entry) => (
            <CampaignRow key={entry.campaign} entry={entry} firstTest={days === 7} />
          ))}
        </section>
      )}
      {otherTraffic.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 font-[family-name:var(--display)] text-xl uppercase">Shared links and untagged visits</h2>
          {untaggedTiming && untaggedTiming.visits > 0 && <p className="mb-3 text-sm">{timingLabel(untaggedTiming)}</p>}
          {otherTraffic.map((entry) => (
            <CampaignRow key={entry.campaign} entry={entry} />
          ))}
        </section>
      )}
    </Layout>
  );
}
