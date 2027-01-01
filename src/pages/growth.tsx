import type { GetServerSidePropsContext, InferGetServerSidePropsType } from "next";
import { NextSeo } from "@/components/Seo";
import { Layout } from "@/components/Layout";
import { getServerAuthSession } from "@/server/common/get-server-auth-session";
import { prisma } from "@/server/db/client";
import { siteConfig } from "@/siteConfig";

export async function getServerSideProps({ req, res }: GetServerSidePropsContext) {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.VERCEL_ENV === "preview") return { notFound: true } as const;
  const session = await getServerAuthSession({ req, res });
  if (!siteConfig.adminUserIds.includes(session?.user?.id ?? "")) {
    return { notFound: true } as const;
  }
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [groups, firstRatings] = await Promise.all([
    prisma.guideVisit.groupBy({
      by: ["landing", "campaign"],
      where: { createdAt: { gte: since }, campaign: { not: "smoke" } },
      _count: { _all: true, maps: true, ratingStart: true, formView: true, photo: true, saved: true },
      orderBy: { _count: { id: "desc" } },
    }),
    prisma.wing.groupBy({
      by: ["userId"],
      where: { userId: { notIn: siteConfig.adminUserIds } },
      having: { createdAt: { _min: { gte: since } } },
    }),
  ]);
  return { props: { groups, newReviewers: firstRatings.length } };
}

export default function Growth({ groups, newReviewers }: InferGetServerSidePropsType<typeof getServerSideProps>) {
  const visits = groups.reduce((total, group) => total + group._count._all, 0);
  const maps = groups.reduce((total, group) => total + group._count.maps, 0);
  return (
    <Layout>
      <NextSeo title="Guide activity" noindex />
      <h1>Last 7 days</h1>
      <p className="my-5 text-xl font-bold">
        {maps} of {visits} visits opened Google Maps · {newReviewers} first-time reviewers
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums [&_th]:p-2 [&_td]:p-2">
          <thead>
            <tr className="border-b-2">
              {["Landing", "Campaign", "Visits", "Maps", "Maps %", "Started", "Form", "Photo", "Saved"].map(
                (label) => <th key={label}>{label}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {groups.map(({ landing, campaign, _count }) => (
              <tr key={landing + "/" + campaign} className="border-b">
                <td>{landing}</td><td>{campaign}</td><td>{_count._all}</td><td>{_count.maps}</td>
                <td>{Math.round(100 * _count.maps / _count._all)}%</td>
                <td>{_count.ratingStart}</td><td>{_count.formView}</td><td>{_count.photo}</td><td>{_count.saved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6">Each visit counts once per action. Maps includes directions. Started counts visits to the rating page, including visits that stopped at sign-in. Form counts visits that reached the signed-in form.</p>
      <p className="mt-3">First-time reviewers are counted sitewide from their earliest public rating. Signed-in admins are excluded.</p>
    </Layout>
  );
}
