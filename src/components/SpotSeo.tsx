import { LocalBusinessJsonLd } from "next-seo";
import Link from "next/link";
import { NextSeo } from "@/components/Seo";
import { env } from "@/env/client.mjs";
import { toCloudinaryOgUrl, toCloudinaryUrl } from "@/lib/cloudinary";
import { streetAddress } from "@/lib/streetAddress";
import type { RouterOutputs } from "@/utils/trpc";

type Spot = RouterOutputs["public"]["getSpot"];

const ratingScale = { bestRating: 10, worstRating: 1 };

function seoText(value: string) {
  // next-seo escapes </script> but misses closing tags with whitespace or a slash.
  return value.trim().replace(/<(?=\/script[\s/])/gi, "‹");
}

function excerpt(body: string) {
  const text = seoText(body).replace(/\s+/g, " ");
  const characters = Array.from(text);
  return characters.length > 80 ? characters.slice(0, 79).join("").trimEnd() + "…" : text;
}

export function UnlistedSpotPage() {
  return (
    <>
      <NextSeo title="Unlisted wing spot" description="We could not verify this spot." noindex />
      <main className="page-width grid max-w-lg justify-items-start gap-5 py-10">
        <h1>This spot is unlisted</h1>
        <p>We could not verify this spot.</p>
        <Link href="/spots" className="font-bold underline">Back to spots</Link>
      </main>
    </>
  );
}

export function SpotSeo({ spot }: { spot: Spot }) {
  const { numWings, rating, wings, venue, place } = spot;
  const mobile = venue?.mobile;
  const rated = numWings > 0;
  const name = seoText(spot.name);
  if (venue?.closed) {
    return (
      <NextSeo
        title={`Wing ratings at ${name} (closed)`}
        description={`This location has closed. Read past wing ratings for ${name}.`}
        noindex
      />
    );
  }
  const city = mobile ? undefined : seoText(place?.city.trim() || spot.city);
  const state = seoText(place?.state.trim() || spot.state);
  const location = mobile ? `the ${mobile.area}` : [city, state].filter(Boolean).join(", ");
  const restaurant = location ? `${name} in ${location}` : name;
  const title = `Wings at ${restaurant}${rated ? ` | ${rating}/10` : ""}`;
  const count = `${numWings} ${numWings === 1 ? "rating" : "ratings"}`;
  const review = wings.find((wing) => wing.review.trim())?.review;
  const description = rated
    ? `Wings at ${restaurant} average ${rating}/10 from ${count}.${review ? ` “${excerpt(review)}”` : ""}`
    : `No wing ratings yet for ${restaurant}. Be the first to rate the wings.`;
  const url = `${env.NEXT_PUBLIC_BASE_URL}/spots/${encodeURIComponent(spot.id)}`;
  const photos = spot.images.map(({ key }) => key.trim()).filter(Boolean);
  const photo = photos[0];

  return (
    <>
      <NextSeo
        title={title}
        description={description}
        canonical={rated ? url : undefined}
        noindex={!rated}
        openGraph={{
          title,
          description,
          url,
          images: photo ? [{
            url: toCloudinaryOgUrl(photo),
            width: 1200,
            height: 630,
            type: "image/jpeg",
            alt: `Wings at ${name}`,
          }] : undefined,
        }}
      />
      <LocalBusinessJsonLd
        type="Restaurant"
        name={name}
        description={description}
        url={url}
        areaServed={mobile?.area}
        address={{
          streetAddress: seoText(streetAddress(spot)) || undefined,
          addressLocality: city,
          addressRegion: state,
          addressCountry: "US",
        }}
        geo={place ? { latitude: place.lat, longitude: place.lng } : undefined}
        image={photos.length ? photos.map((key) => toCloudinaryUrl(key, 800)) : undefined}
        aggregateRating={rated ? {
          ...ratingScale,
          ratingValue: rating,
          ratingCount: numWings,
        } : undefined}
        review={rated ? wings.map((wing) => ({
          author: { name: seoText(wing.user.name ?? "") || "Anonymous" },
          datePublished: wing.createdAt.toISOString(),
          reviewBody: seoText(wing.review) || undefined,
          reviewRating: { ...ratingScale, ratingValue: wing.rating },
        })) : undefined}
        servesCuisine={["Chicken Wings", "Buffalo Wings"]}
      />
    </>
  );
}
