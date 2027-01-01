import type { InferGetStaticPropsType } from "next";
import Link from "next/link";
import { CarouselJsonLd } from "next-seo";
import { Map } from "lucide-react";
import { Layout } from "@/components/Layout";
import { NextSeo } from "@/components/Seo";
import { ShareLink } from "@/components/ShareLink";
import { SpotGrid } from "@/components/SpotGrid";
import { env } from "@/env/client.mjs";
import { cityGuides } from "@/lib/cityGuides";
import { toCloudinaryOgUrl } from "@/lib/cloudinary";
import type { getCityGuideProps } from "@/server/cityGuide";

export function CityGuide({ guide, spots }: InferGetStaticPropsType<typeof getCityGuideProps>) {
  const { city, state, path } = cityGuides[guide];
  const ratings = spots.reduce((total, spot) => total + spot.numWings, 0);
  const spotCount = `${spots.length} ${spots.length === 1 ? "spot" : "spots"}`;
  const ratingCount = `${ratings} ${ratings === 1 ? "rating" : "ratings"}`;
  const guideTitle = `Best wings in ${city}, ${state}`;
  const title = `${guideTitle} | Naked Extra Crispy`;
  const description = `Compare ${spotCount} for Buffalo wings in ${city}, ranked by ${ratingCount}. See photos, get directions and check when each spot was last rated.`;
  const url = `${env.NEXT_PUBLIC_BASE_URL}${path}`;
  const featured = spots.find((spot) => spot.images.length);
  const photo = featured?.images[0];

  return (
    <Layout wide>
      <NextSeo
        title={title}
        description={description}
        canonical={url}
        openGraph={{
          title, description, url,
          images: photo ? [{
            url: toCloudinaryOgUrl(photo.key),
            width: 1200,
            height: 630,
            type: "image/jpeg",
            alt: `Wings at ${featured.name}`,
          }] : undefined,
        }}
      />
      <CarouselJsonLd urls={spots.map(({ id }) => `${env.NEXT_PUBLIC_BASE_URL}/spots/${id}`)} />
      <div className="page-width py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="headline">Best wings in {city}</h1>
            <p className="mt-2 font-semibold">{spotCount} · {ratingCount} · Highest scores first</p>
            {guide === "nyc" && (
              <p className="mt-1 text-sm">Some ratings are several years old. Check hours and menus before you go.</p>
            )}
          </div>
          <div className="flex flex-wrap items-start gap-4">
            <Link className="punch dice" prefetch={false} href={{ pathname: "/map", query: {
              filters: JSON.stringify({ city }), sortBy: "rating",
            } }}>
              <Map aria-hidden="true" /> Show map
            </Link>
            <ShareLink key={guide} kind="guide" title={guideTitle} />
          </div>
        </div>
        <SpotGrid spots={spots} guide />
      </div>
    </Layout>
  );
}
