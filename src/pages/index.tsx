import type { NextPage } from "next";
import Head from "next/head";
import { trpc } from "../utils/trpc";
import React from "react";
import { SpotsDisplay } from "../components/SpotsDisplay";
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
  return (
    <Layout wide>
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
