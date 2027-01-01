import type { NextPage } from "next";
import { trpc } from "../utils/trpc";
import { NextSeo } from "@/components/Seo";
import { env } from "@/env/client.mjs";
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
      <NextSeo
        title={`Buffalo wing map | ${siteConfig.title}`}
        description="Find local Buffalo wing spots on the map. Filter by city or score, compare nearby restaurants and get directions."
        canonical={`${env.NEXT_PUBLIC_BASE_URL}/map`}
      />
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
