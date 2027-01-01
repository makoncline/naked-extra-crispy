import { cityGuideFor, cityGuides } from "@/lib/cityGuides";
import { formatReviewers } from "@/lib/formatReviewers";
import { trackVisit } from "@/lib/guideVisit";
import type {
  GetStaticPaths,
  GetStaticPropsContext,
  InferGetStaticPropsType,
} from "next";
import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { trpc } from "../../../utils/trpc";
import Error from "next/error";
import { Loading } from "../../../components/Loading";
import Link from "next/link";
import { EarlyVisit } from "@/components/EarlyVisit";
import { Layout } from "../../../components/Layout";
import { ImageDisplay } from "../../../components/ImageDisplay";
import { Card } from "../../../components/Card";
import { WingsDisplay } from "../../../components/WingsDisplay";
import { ShareLink } from "@/components/ShareLink";
import { SpotSeo, UnlistedSpotPage } from "@/components/SpotSeo";
import { TruckSchedule, VenueNote } from "@/components/SpotInfo";
import { siteConfig } from "../../../siteConfig";
import { prisma } from "../../../server/db/client";
import { appRouter } from "../../../server/trpc/router/_app";
import { createServerSideHelpers } from "@trpc/react-query/server";
import { createContextInner } from "../../../server/trpc/context";
import superjson from "superjson";
import { RatingDisplay } from "../../../components/RatingDisplay";
import { ArrowDown, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

const Spot = (props: InferGetStaticPropsType<typeof getStaticProps>) => {
  if ("unlisted" in props) return <UnlistedSpotPage />;
  return <SpotDetail spotId={props.id} />;
};

const SpotDetail = ({ spotId }: { spotId: string }) => {
  const { data: spot, isLoading } = trpc.public.getSpot.useQuery({ spotId });
  if (isLoading) {
    return <Loading />;
  }
  if (!spot) {
    return <Error statusCode={404} />;
  }
  const { name, wings, venue } = spot;
  if (venue?.unlisted) return <UnlistedSpotPage />;
  const reviewers = wings.length > 1
    ? formatReviewers(new Set(wings.map((wing) => wing.user.id)).size)
    : undefined;
  const guide = cityGuideFor(spot);
  const mobile = venue?.mobile;
  const location = mobile ? `the ${mobile.area}` : [spot.city, spot.state].filter(Boolean).join(", ");
  const score = spot.numWings > 0 ? ` · ${spot.rating}/10` : "";
  const shareTitle = venue?.closed
    ? `Wing ratings at ${name} (closed)`
    : `Wings at ${name}${location ? ` in ${location}` : ""}`;
  return (
    <>
      <EarlyVisit landing="spot" />
      <SpotSeo spot={spot} />
      <Layout>
        {guide && (
          <Link href={cityGuides[guide].path} className="mb-4 inline-block font-bold underline">
            All {cityGuides[guide].area} wing spots
          </Link>
        )}
        <h1 className="wrap-anywhere">{name}</h1>
        <VenueNote venue={venue} />
        <div className="h-8" />
        <Card>
          <ImageDisplay
            imageKeys={spot.images.map((image) => image.key)}
            priority
          />
          <Card.Body className="justify-between">
            <div className="grid gap-5">
              {mobile ? (
                <TruckSchedule name={name} mobile={mobile} />
              ) : spot.place ? (
                <a
                  onClick={() => trackVisit("maps")}
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(spot.place.name)}&query_place_id=${spot.place.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 font-bold"
                  aria-label={`Open ${name} in Google Maps`}
                >
                  <MapPin className="shrink-0 text-destructive" />
                  {spot.place.address || `${spot.city}, ${spot.state}`}
                </a>
              ) : (
                <p>{spot.city}, {spot.state}</p>
              )}
              {spot.numWings > 0 && (
                <div>
                  <RatingDisplay rating={spot.rating} />
                  {reviewers && <p className="mt-2 text-sm">Rated by {reviewers}</p>}
                </div>
              )}
            </div>
            <div className="grid gap-3">
              {spot.numWings > 0 && (
                <Button asChild size="lg">
                  <Link href="#results">
                    Read {spot.numWings} {spot.numWings === 1 ? "rating" : "ratings"} <ArrowDown />
                  </Link>
                </Button>
              )}
              {!venue?.closed && (
                <Button asChild variant="secondary" size="lg">
                  <Link href={`/spots/${spotId}/addWing`}><Plus /> Add rating</Link>
                </Button>
              )}
              <ShareLink key={spotId} kind="spot" title={shareTitle + score} />
            </div>
          </Card.Body>
        </Card>
        {(!venue?.closed || wings.length > 0) && (
          <>
            <h2 className="headline mt-12 mb-5">Wing ratings</h2>
            <WingsDisplay wings={wings} reviewers={reviewers} />
          </>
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
  const spotId = context.params?.id;
  if (!spotId) return { notFound: true } as const;
  try {
    const spot = await ssg.public.getSpot.fetch({ spotId });
    if (spot.venue?.unlisted) {
      return { props: { unlisted: true }, revalidate: siteConfig.revalidate } as const;
    }
  } catch (error) {
    const cause = error instanceof TRPCError ? error.cause : error;
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2025") {
      return { notFound: true, revalidate: siteConfig.revalidate } as const;
    }
    throw error;
  }
  return {
    props: {
      trpcState: ssg.dehydrate(),
      id: spotId,
    },
    revalidate: siteConfig.revalidate,
  };
}

export const getStaticPaths: GetStaticPaths = async () => {
  const spots = await prisma.spot.findMany({
    select: {
      id: true,
    },
  });
  return {
    paths: spots.map((spot) => ({
      params: {
        id: spot.id,
      },
    })),
    fallback: "blocking",
  };
};

export default Spot;
