import type { GetServerSidePropsContext, InferGetServerSidePropsType } from "next";
import Link from "next/link";
import { NextSeo } from "@/components/Seo";
import { Layout } from "@/components/Layout";
import { getServerAuthSession } from "@/server/common/get-server-auth-session";
import { prisma } from "@/server/db/client";
import { growthReport, type Counts } from "@/server/growthReport";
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
const labels = {
  visits: "Visits", engaged: "Engaged", maps: "Maps", shares: "Shares",
  started: "Started", form: "Signed-in form", photo: "Photo uploaded", saved: "Saved",
};

function Metrics({ counts, steps, compact = false }: {
  counts: Counts;
  steps: readonly (keyof Counts)[];
  compact?: boolean;
}) {
  return (
    <dl className="grid grid-cols-4 gap-y-3 text-center tabular-nums">
      {steps.map((step) => (
        <div key={step} className="flex flex-col px-0.5">
          <dt className="text-sm leading-tight font-semibold text-balance">{labels[step]}</dt>
          <dd className={compact ? "order-first text-xl font-bold" : "order-first font-[family-name:var(--display)] text-4xl"}>
            {counts[step]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function Growth({
  days, groups, totals, sharedLinkVisits, newReviewers,
}: InferGetServerSidePropsType<typeof getServerSideProps>) {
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

      {totals.visits < 30 && (
        <p className="mt-4 border-l-4 border-(--hot) pl-3 text-sm font-semibold">
          {totals.visits === 0 ? "No visits started in this period." : "Too few visits to compare rates."}{" "}
          {days === 7 ? "Check the last 28 days." : "Check that each campaign link has its own tag."}
        </p>
      )}

      <div className="my-5 grid divide-y-2 rounded-lg border-2 bg-card shadow-[3px_3px_var(--ink)] md:grid-cols-2 md:divide-x-2 md:divide-y-0">
        <section className="py-4">
          <h2 className="mb-3 px-4 font-[family-name:var(--display)] text-2xl uppercase">Dinner discovery</h2>
          <Metrics counts={totals} steps={discovery} />
          <p className="mt-3 flex items-center justify-between gap-2 px-4 text-sm">Visits with a shared link tag <strong className="text-lg">{sharedLinkVisits}</strong></p>
        </section>
        <section className="py-4">
          <h2 className="mb-3 px-4 font-[family-name:var(--display)] text-2xl uppercase">Rating attempts</h2>
          <Metrics counts={totals} steps={ratings} />
          <p className="mt-3 flex items-center justify-between gap-2 px-4 text-sm">First-time reviewers sitewide <strong className="text-lg">{newReviewers}</strong></p>
        </section>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-bold">How to read the counts</summary>
        <div className="grid max-w-prose gap-2">
          <p>A visit is one session that started in this period. Each action counts once per session. We exclude signed-in admins and the exact campaign tag <code>smoke</code>.</p>
          <p>Direct includes visits without a visible referral source. Older visits have an unknown source and lack engagement and share data.</p>
          <p>Engaged means someone chose a spot, guide, review or map, or took another action after landing. Google Maps and directions show intent only.</p>
          <p>Shares count successful handoffs to a share app or link copies. We cannot tell how many people received a link. Visits tagged <code>share-guide</code> or <code>share-spot</code> count separately.</p>
          <p>Started includes visits that stopped at sign-in. The form requires sign-in. We count first-time reviewers by each non-admin account’s earliest remaining rating across the site.</p>
        </div>
      </details>

      {groups.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 font-[family-name:var(--display)] text-xl uppercase">Landing · Source · Campaign</h2>
          {groups.map(({ landing, source, campaign, counts }) => (
            <article key={`${landing}/${source}/${campaign}`} className="border-t-2 py-4">
              <h3 className="mb-3 font-bold wrap-anywhere">
                <span className="capitalize">{landing} · {source}</span> · {campaign}
              </h3>
              <div className="grid gap-y-3 md:grid-cols-2">
                <Metrics counts={counts} steps={discovery} compact />
                <Metrics counts={counts} steps={ratings} compact />
              </div>
            </article>
          ))}
        </section>
      )}
    </Layout>
  );
}
