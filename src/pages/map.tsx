import type { NextPage } from "next";
import { trpc } from "../utils/trpc";
import React from "react";
import { Layout } from "../components/Layout";
import { Loading } from "../components/Loading";

import { createServerSideHelpers } from "@trpc/react-query/server";
import { createContextInner } from "../server/trpc/context";
import { appRouter } from "../server/trpc/router/_app";
import superjson from "superjson";
import { SpotsDisplay } from "../components/SpotsDisplay";
import { siteConfig } from "../siteConfig";

const Map: NextPage = () => {
  const { data: spots, status } = trpc.public.getAllSpots.useQuery();
  const isLoading = status === "pending";
  return (
    <Layout wide>
      <div className="page-width pt-4 pb-8 sm:pt-7">
        {isLoading ? <Loading /> : <SpotsDisplay spots={spots} startWithMap />}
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

export default Map;
