import type {
  GetStaticPaths,
  GetStaticPropsContext,
  InferGetStaticPropsType,
} from "next";
import { useEffect, useRef } from "react";
import { isTRPCClientError } from "@trpc/client";
import { TRPCError } from "@trpc/server";
import { trpc } from "../../utils/trpc";
import Error from "next/error";
import { Loading } from "../../components/Loading";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { EarlyVisit } from "@/components/EarlyVisit";
import { Layout } from "../../components/Layout";
import { WingDisplay } from "../../components/WingDisplay";
import { TruckSchedule, VenueNote } from "@/components/SpotInfo";
import { cityGuideFor, cityGuides } from "@/lib/cityGuides";
import { toCloudinaryOgUrl } from "@/lib/cloudinary";
import { formatDate } from "@/lib/formatDate";
import { trackVisit } from "@/lib/guideVisit";
import { MapPin, Plus } from "lucide-react";
import { createServerSideHelpers } from "@trpc/react-query/server";
import { appRouter, type AppRouter } from "../../server/trpc/router/_app";
import { createContextInner } from "../../server/trpc/context";
import { prisma } from "../../server/db/client";
import superjson from "superjson";
import { env } from "../../env/client.mjs";
import { siteConfig } from "../../siteConfig";
import { NextSeo } from "../../components/Seo";
import { Button } from "@/components/ui/button";

function reviewExcerpt(review: string) {
  const text = review.replace(/\s+/g, " ");
  if (text.length <= 160) return text;
  const end = text.lastIndexOf(" ", 159);
  return text.slice(0, end > 0 ? end : 159) + "…";
}

const Wing = ({ id }: InferGetStaticPropsType<typeof getStaticProps>) => (
  <WingReview key={id} wingId={id} />
);

const WingReview = ({ wingId }: { wingId: string }) => {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: session } = useSession();
  const deleting = useRef(false);
  useEffect(() => {
    return () => {
      deleting.current = false;
    };
  }, []);
  const deleteWing = trpc.auth.deleteWing.useMutation();
  const isDeleting =
    deleteWing.isPending ||
    deleteWing.isSuccess ||
    deleteWing.error?.data?.code === "NOT_FOUND";
  const { data: wing, error, isPending } = trpc.public.getWing.useQuery(
    { wingId },
    {
      enabled: !isDeleting,
      retry: (failureCount, error) =>
        error.data?.code !== "NOT_FOUND" && failureCount < 3,
    }
  );
  if (isPending) {
    return <Loading />;
  }
  if (!isDeleting && error?.data?.code === "NOT_FOUND") {
    return <Error statusCode={404} />;
  }
  if (!wing) {
    return <Error statusCode={500} />;
  }
  const isCreator = session?.user?.id === wing.user.id;
  const handleDelete = async () => {
    if (deleting.current) return;
    if (!window.confirm("Delete this rating? This can't be undone.")) return;
    deleting.current = true;
    let spotId = wing.spot.id;
    try {
      const deletedWing = await deleteWing.mutateAsync({ wingId });
      spotId = deletedWing.spotId;
    } catch (error) {
      if (!isTRPCClientError<AppRouter>(error) || error.data?.code !== "NOT_FOUND") {
        deleting.current = false;
        return;
      }
    }
    void utils.public.getWing.invalidate({ wingId }, { refetchType: "none" });
    void utils.public.getAllWings.invalidate();
    void utils.public.getAllSpots.invalidate();
    void utils.public.getRatings.invalidate();
    void utils.public.getSpot.invalidate({ spotId });
    if (deleting.current) void router.replace(`/spots/${spotId}`);
  };
  const { spot } = wing;
  const { closed, mobile } = spot.venue ?? {};
  const guide = cityGuideFor({ ...spot, numWings: 1 });
  const location = mobile ? `the ${mobile.area}` : `${spot.city}, ${spot.state}`;
  const directions = !closed && !mobile && spot.place && new URLSearchParams({
    api: "1",
    destination: `${spot.place.name}, ${location}`,
    destination_place_id: spot.place.id,
  });
  const title = closed
    ? `${spot.name} (closed) wing review – ${wing.rating}/10`
    : `${spot.name} in ${location} wing review – ${wing.rating}/10 (${formatDate(wing.createdAt)})`;
  const photo = wing.images.find((image) => image.type === "main") ?? wing.images[0];
  const description = reviewExcerpt(
    wing.review.trim() ||
      `A diner gave the Buffalo wings at ${spot.name} in ${location} a score of ${wing.rating}/10.`
  );
  return (
    <>
      {!spot.venue?.unlisted && <EarlyVisit landing="wing" />}
      <NextSeo
        title={`${title} | ${siteConfig.title}`}
        description={description}
        canonical={closed ? undefined : `${env.NEXT_PUBLIC_BASE_URL}/wings/${wing.id}`}
        noindex={closed}
        openGraph={{
          images: photo ? [{
            url: toCloudinaryOgUrl(photo.key),
            width: 1200,
            height: 630,
            type: "image/jpeg",
            alt: `Wings at ${spot.name}`,
          }] : undefined,
        }}
      />
      <Layout>
        {guide && (
          <Link href={cityGuides[guide].path} className="mb-4 inline-block font-bold underline">
            All {cityGuides[guide].area} wing spots
          </Link>
        )}
        <h1 className="mb-2 wrap-anywhere">{spot.name}</h1>
        <VenueNote venue={spot.venue} />
        {!closed && (mobile ? (
          <TruckSchedule name={spot.name} mobile={mobile} />
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>{location}</span>
            {directions && (
              <a
                href={`https://www.google.com/maps/dir/?${directions}`}
                onClick={() => trackVisit("maps")}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 font-bold underline"
                aria-label={`Directions to ${spot.name} in Google Maps`}
              >
                <MapPin size={16} aria-hidden="true" /> Directions
              </a>
            )}
          </div>
        ))}
        <div className="mt-4 mb-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/spots/${spot.id}`}>View spot</Link>
          </Button>
          {!closed && (
            <Button asChild variant="secondary">
              <Link href={`/spots/${spot.id}/addWing`}><Plus /> Add rating</Link>
            </Button>
          )}
        </div>
        <WingDisplay wing={wing} />
        <div className="h-8" />
        {isCreator && (
          <div className="flex flex-col items-end gap-2">
            {deleteWing.isError && !isDeleting && (
              <p role="alert" className="text-sm text-destructive">
                Failed to delete rating. Please try again.
              </p>
            )}
            <Button
              type="button"
              onClick={handleDelete}
              variant="ghost"
              disabled={isDeleting}
              className="h-auto p-0 text-xs text-muted-foreground underline underline-offset-2"
            >
              {isDeleting ? "Deleting rating…" : "Delete rating"}
            </Button>
          </div>
        )}
      </Layout>
    </>
  );
};

export async function getStaticProps(
  context: GetStaticPropsContext<{ id: string }>
) {
  const ssg = createServerSideHelpers({
    router: appRouter,
    ctx: await createContextInner({ session: null }),
    transformer: superjson,
  });
  const wingId = context.params?.id;
  if (!wingId) return { notFound: true } as const;
  try {
    await ssg.public.getWing.fetch({ wingId });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") {
      return { notFound: true, revalidate: siteConfig.revalidate } as const;
    }
    throw error;
  }
  return {
    props: {
      trpcState: ssg.dehydrate(),
      id: wingId,
    },
    revalidate: siteConfig.revalidate,
  };
}

export const getStaticPaths: GetStaticPaths = async () => {
  const wings = await prisma.wing.findMany({
    select: {
      id: true,
    },
  });
  return {
    paths: wings.map((wing) => ({
      params: {
        id: wing.id,
      },
    })),
    fallback: "blocking",
  };
};

export default Wing;
