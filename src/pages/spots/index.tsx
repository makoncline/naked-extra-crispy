import type { NextPage } from "next";
import { trpc } from "../../utils/trpc";
import { NextSeo } from "@/components/Seo";
import { env } from "@/env/client.mjs";
import { SpotsDisplay } from "../../components/SpotsDisplay";
import { EarlyVisit } from "@/components/EarlyVisit";
import { Layout } from "../../components/Layout";
import { Loading } from "../../components/Loading";

import { createServerSideHelpers } from "@trpc/react-query/server";
import { createContextInner } from "../../server/trpc/context";
import { appRouter } from "../../server/trpc/router/_app";
import superjson from "superjson";
import { siteConfig } from "../../siteConfig";

const Home: NextPage = () => {
  const { data: spots, status } = trpc.public.getAllSpots.useQuery();
  const isLoading = status === "pending";
  return (
    <>
      <EarlyVisit landing="spots" />
      <Layout wide>
        <NextSeo
          title={`Local Buffalo wing spots | ${siteConfig.title}`}
          description="Search Buffalo wing spots by city or state. Compare ratings and photos, read reviews and find a restaurant near you."
          canonical={`${env.NEXT_PUBLIC_BASE_URL}/`}
        />
        <div className="page-width py-10">
          {isLoading ? <Loading /> : <SpotsDisplay spots={spots} />}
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
