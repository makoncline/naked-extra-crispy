import { useEffect } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { keepPreviousData } from "@tanstack/react-query";
import { maxRatingsBatch, ratingsQuery } from "@/lib/ratingsQuery";
import { trpc } from "../utils/trpc";
import Error from "next/error";
import { Button } from "@/components/ui/button";
import { Loading } from "../components/Loading";
import { EarlyVisit } from "@/components/EarlyVisit";
import { Layout } from "../components/Layout";
import { NextSeo } from "../components/Seo";
import { createServerSideHelpers } from "@trpc/react-query/server";
import { appRouter } from "../server/trpc/router/_app";
import { createContextInner } from "../server/trpc/context";
import superjson from "superjson";
import { env } from "../env/client.mjs";
import { WingsDisplay } from "../components/WingsDisplay";
import { siteConfig } from "../siteConfig";

const ratingsRevalidateSeconds = 5 * 60;

const Wings = () => {
  const router = useRouter();
  const { status } = useSession();
  const enabled = router.isReady && status !== "loading";
  const { sort, reverse, show } = ratingsQuery(router.query);
  const {
    data, isFetching, isPlaceholderData, isError, hasNextPage, fetchNextPage, refetch,
  } = trpc.public.getRatings.useInfiniteQuery(
    { sort, reverse },
    {
      enabled,
      staleTime: status === "authenticated" ? 0 : ratingsRevalidateSeconds * 1000,
      placeholderData: keepPreviousData,
      getNextPageParam(last, pages) {
        if (last.incomplete) return;
        const loaded = pages.reduce((sum, page) => sum + page.wings.length, 0);
        const remaining = Math.min(show, pages[0]?.total ?? 0) - loaded;
        const lastWing = last.wings.at(-1);
        if (remaining > 0 && lastWing) {
          return { id: lastWing.id, take: Math.min(remaining, maxRatingsBatch) };
        }
      },
    }
  );

  const incomplete = !isPlaceholderData && data?.pages.at(-1)?.incomplete;
  useEffect(() => {
    if (incomplete) void refetch({ cancelRefetch: false });
  }, [incomplete, refetch]);

  useEffect(() => {
    if (enabled && hasNextPage && !isFetching && !isError) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [data, enabled, hasNextPage, isFetching, isError, fetchNextPage]);

  if (isError && !data) {
    return <Error statusCode={500} />;
  }
  const total = data?.pages[0]?.total;
  if (!data || total == null) {
    return <Loading />;
  }
  return (
    <>
      <EarlyVisit landing="ratings" />
      <Layout>
        <NextSeo
          title={`Buffalo wing reviews and ratings | ${siteConfig.title}`}
          description="Read Buffalo wing reviews from local diners, see their photos and compare scores out of 10. Sort by date or rating."
          canonical={`${env.NEXT_PUBLIC_BASE_URL}/ratings`}
        />
        <h1>Wing ratings</h1>
        <div className="h-4" />
        <WingsDisplay
          wings={data.pages.flatMap((page) => page.wings)}
          directory={{ total, loading: isPlaceholderData || !!incomplete || (hasNextPage && !isError) }}
        />
        {(isError || (incomplete && !isFetching)) && (
          <Button onClick={() => void refetch()}>Retry loading ratings</Button>
        )}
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
  await ssg.public.getRatings.fetchInfinite({ sort: "date", reverse: false });
  return {
    props: {
      trpcState: ssg.dehydrate(),
    },
    revalidate: ratingsRevalidateSeconds,
  };
}

export default Wings;
