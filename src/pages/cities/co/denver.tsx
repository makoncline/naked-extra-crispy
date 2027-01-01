import type { InferGetStaticPropsType } from "next";
import Link from "next/link";
import { Map } from "lucide-react";
import { Layout } from "@/components/Layout";
import { NextSeo } from "@/components/Seo";
import { SpotGrid } from "@/components/SpotsDisplay";
import { env } from "@/env/client.mjs";
import { toCloudinaryUrl } from "@/lib/cloudinary";
import { createContextInner } from "@/server/trpc/context";
import { appRouter } from "@/server/trpc/router/_app";
import { siteConfig } from "@/siteConfig";

export async function getStaticProps() {
  const caller = appRouter.createCaller(await createContextInner({ session: null }));
  const spots = (await caller.public.getAllSpots())
    .filter((spot) => spot.city === "Denver" && spot.state === "CO" && spot.numWings > 0)
    .sort((a, b) => b.rating - a.rating || b.numWings - a.numWings || a.name.localeCompare(b.name));
  return { props: { spots }, revalidate: siteConfig.revalidate };
}

export default function Denver({ spots }: InferGetStaticPropsType<typeof getStaticProps>) {
  const ratings = spots.reduce((total, spot) => total + spot.numWings, 0);
  const title = "Best wings in Denver, CO | Naked Extra Crispy";
  const description = `Compare ${spots.length} Denver wing spots by score, with photos and ${ratings} ratings. Find crispy Buffalo wings and see what to order.`;
  const url = `${env.NEXT_PUBLIC_BASE_URL}/cities/co/denver`;
  const photo = spots[0]?.images[0];
  return (
    <Layout wide title={title} description={description}>
      <NextSeo title={title} description={description} canonical={url}
        openGraph={{ title, description, url, images: photo ? [
          { url: toCloudinaryUrl(photo.key, 600), alt: `Wings at ${spots[0]?.name}` },
        ] : undefined }}
      />
      <div className="page-width py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="headline">Best wings in Denver</h1>
            <p className="mt-2 font-semibold">{spots.length} spots · {ratings} ratings · Highest scores first</p>
          </div>
          <Link className="punch dice" href={{ pathname: "/map", query: {
            filters: JSON.stringify({ city: "Denver" }), sortBy: "rating",
          } }}>
            <Map aria-hidden="true" /> Show map
          </Link>
        </div>
        <SpotGrid spots={spots} showAddress />
      </div>
    </Layout>
  );
}
