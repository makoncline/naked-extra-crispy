import type { NextPage } from "next";
import Head from "next/head";
import { trpc } from "../utils/trpc";
import { NextSeo } from "@/components/Seo";
import { env } from "@/env/client.mjs";
import { SpotsDisplay } from "../components/SpotsDisplay";
import { EarlyVisit } from "@/components/EarlyVisit";
import { Layout } from "../components/Layout";
import { Hero } from "../components/Hero";
import { Loading } from "../components/Loading";
import { Contact } from "../components/Contact";
import { useSession } from "next-auth/react";

import { createServerSideHelpers } from "@trpc/react-query/server";
import { createContextInner } from "../server/trpc/context";
import { appRouter } from "../server/trpc/router/_app";
import superjson from "superjson";
import { siteConfig } from "../siteConfig";

const Home: NextPage = () => {
  const { data: spots, status } = trpc.public.getAllSpots.useQuery();
  const { data: session } = useSession();
  const isLoading = status === "pending";
  const ratedSpots = spots?.filter((spot) => spot.numWings > 0) ?? [];
  const ratings = ratedSpots.reduce((total, spot) => total + spot.numWings, 0);
  const spotCount = `${ratedSpots.length} ${ratedSpots.length === 1 ? "spot" : "spots"}`;
  const ratingCount = `${ratings} ${ratings === 1 ? "rating" : "ratings"}`;
  const title = `Buffalo wing reviews and map${ratedSpots.length ? ` (${spotCount})` : ""} | ${siteConfig.title}`;
  const description = ratings
    ? `Explore ${ratingCount} for Buffalo wings at ${spotCount}. Find wings near you on the map or browse the Denver and New York City guides.`
    : "Find Buffalo wing spots on the map, read reviews and add your own rating.";
  return (
    <>
      <EarlyVisit landing="home" />
      <Layout wide>
        <NextSeo
          title={title}
          description={description}
          canonical={`${env.NEXT_PUBLIC_BASE_URL}/`}
        />
        <Head>
          <meta name="google-site-verification" content="xfpqBD3U29mpKqPf2a4H7tJuUzo3sHQ1JH4YEZ9X0P8" />
        </Head>
        <Hero spots={spots} />
        <div className="page-width py-7">
          {isLoading ? <Loading /> : <SpotsDisplay spots={spots} home />}
          <div className="mx-auto mt-12 max-w-xl">
            <Contact userEmail={session?.user?.email || undefined} />
          </div>
        </div>
      </Layout>
    </>
  );
};

export async function getStaticProps() {
  const ssg = createServerSideHelpers({
    router: appRouter,
    ctx: await createContextInner({ session: null }),
    transformer: superjson,
  });
  await ssg.public.getAllSpots.prefetch();
  return {
    props: {
      trpcState: ssg.dehydrate(),
    },
    revalidate: siteConfig.revalidate,
  };
}

export default Home;
