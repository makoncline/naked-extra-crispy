import { trackVisit } from "@/lib/guideVisit";
import type {
  GetStaticPaths,
  GetStaticPropsContext,
  InferGetStaticPropsType,
} from "next";
import React from "react";
import { trpc } from "../../../utils/trpc";
import Error from "next/error";
import { Loading } from "../../../components/Loading";
import Link from "next/link";
import { Layout } from "../../../components/Layout";
import { ImageDisplay } from "../../../components/ImageDisplay";
import { Card } from "../../../components/Card";
import { WingsDisplay } from "../../../components/WingsDisplay";
import { LocalBusinessJsonLd } from "next-seo";
import { toCloudinaryUrl } from "../../../lib/cloudinary";
import { siteConfig } from "../../../siteConfig";
import { prisma } from "../../../server/db/client";
import { appRouter } from "../../../server/trpc/router/_app";
import { createServerSideHelpers } from "@trpc/react-query/server";
import { createContextInner } from "../../../server/trpc/context";
import superjson from "superjson";
import { env } from "../../../env/client.mjs";
import { RatingDisplay } from "../../../components/RatingDisplay";
import { NextSeo } from "../../../components/Seo";
import { ArrowDown, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/formatDate";

const Spot = (props: InferGetStaticPropsType<typeof getStaticProps>) => {
  const { id: spotId } = props;
  const { data: spot, isLoading } = trpc.public.getSpot.useQuery({ spotId });
  if (isLoading) {
    return <Loading />;
  }
  if (!spot) {
    return <Error statusCode={404} />;
  }
  const { name, wings } = spot;
  const titlePartTwo = spot.place
    ? `${spot.place.city}, ${spot.place.state}`
    : siteConfig.title;
  const title = `${name} - ${titlePartTwo}`;
  const description = `Check out reviews and photos of wings from ${name}.`;
  const url = `${env.NEXT_PUBLIC_BASE_URL}/spots/${spotId}`;
  const geo = spot.place
    ? {
        latitude: spot.place.lat,
        longitude: spot.place.lng,
      }
    : undefined;
  return (
    <>
      <NextSeo
        title={title}
        description={description}
        canonical={url}
        openGraph={{
          url,
          title,
          description,
          images: [
            {
              url: spot.images[0]
                ? toCloudinaryUrl(spot.images[0].key, 800)
                : `${env.NEXT_PUBLIC_BASE_URL}/mainWing.webp`,
              width: 800,
              height: 800,
              alt: `${name} wings`,
            },
          ],
        }}
      />
      <LocalBusinessJsonLd
        type="Restaurant"
        name={name}
        description={description}
        url={url}
        address={{
          addressCountry: "US",
          addressLocality: spot.place?.city,
          addressRegion: spot.place?.state,
        }}
        {...(geo ? { geo } : {})}
        image={spot.images.map((image) => toCloudinaryUrl(image.key, 800))}
        aggregateRating={{
          ratingValue: spot.rating,
          ratingCount: spot.numWings,
        }}
        review={spot.wings.map((rating) => ({
          author: rating.user.name ?? "Anonymous",
          datePublished: formatDate(rating.createdAt),
          reviewBody: rating.review,
          reviewRating: {
            bestRating: "10",
            worstRating: "1",
            ratingValue: rating.rating,
          },
        }))}
        servesCuisine={["Chicken Wings", "Buffalo Wings"]}
      />
      <Layout title={title} description={description}>
        {spot.city === "Denver" && spot.state === "CO" && (
          <Link href="/cities/co/denver" className="mb-4 inline-block font-bold underline">
            All Denver wing spots
          </Link>
        )}
        <h1>{spot.name}</h1>
        <div className="h-8" />
        <Card>
          <ImageDisplay
            imageKeys={spot.images.map((image) => image.key)}
            priority
          />
          <Card.Body className="justify-between">
            <div className="grid gap-5">
              {spot.place ? (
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
              {spot.numWings > 0 && <RatingDisplay rating={spot.rating} />}
            </div>
            <div className="grid gap-3">
              {spot.numWings > 0 && (
                <Button asChild size="lg">
                  <Link href="#results">
                    Read {spot.numWings} {spot.numWings === 1 ? "rating" : "ratings"} <ArrowDown />
                  </Link>
                </Button>
              )}
              <Button asChild variant="secondary" size="lg">
                <Link href={`/spots/${spotId}/addWing`}><Plus /> Add rating</Link>
              </Button>
            </div>
          </Card.Body>
        </Card>
        <h2 className="headline mt-12 mb-5">Wing ratings</h2>
        <WingsDisplay wings={wings} />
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
  const spotId = context.params?.id as string;
  await ssg.public.getSpot.prefetch({ spotId });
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
