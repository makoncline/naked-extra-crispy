import { useSyncExternalStore } from "react";
import type { InferGetStaticPropsType } from "next";
import Link from "next/link";
import { useRouter } from "next/router";
import { CarouselJsonLd } from "next-seo";
import { Map } from "lucide-react";
import { Layout } from "@/components/Layout";
import { NextSeo } from "@/components/Seo";
import { ShareLink } from "@/components/ShareLink";
import { SpotGrid } from "@/components/SpotGrid";
import { Button } from "@/components/ui/button";
import { env } from "@/env/client.mjs";
import { cityGuides, denverRadiusMiles } from "@/lib/cityGuides";
import { formatReviewers } from "@/lib/formatReviewers";
import { guideVisitScript, trackVisit } from "@/lib/guideVisit";
import { siteConfig } from "@/siteConfig";
import type { getCityGuideProps } from "@/server/cityGuide";

type GuideProps = InferGetStaticPropsType<typeof getCityGuideProps>;

function counts(spots: GuideProps["spots"]) {
  const ratings = spots.reduce((total, spot) => total + spot.numWings, 0);
  return {
    spotCount: `${spots.length} ${spots.length === 1 ? "spot" : "spots"}`,
    ratingCount: `${ratings} ${ratings === 1 ? "rating" : "ratings"}`,
  };
}

function reviewerCoverage(spots: GuideProps["spots"]) {
  if (!spots.length) return "";
  let count = 0;
  for (const { reviewerCount } of spots) {
    if (reviewerCount === null) return "";
    if (spots.length === 1) return `The only spot in this guide has ${formatReviewers(reviewerCount)}. `;
    if (reviewerCount > 1) count++;
  }
  return `Across the full guide, ${count} of ${spots.length} spots ${count === 1 ? "has" : "have"} more than one reviewer. `;
}

const subscribe = () => () => {};

export function CityGuide({ guide, spots }: GuideProps) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const { city, state, area, path } = cityGuides[guide];
  const { spotCount, ratingCount } = counts(spots);
  const guideTitle = `Best wings in ${city}, ${state}${guide === "denver" ? ", and nearby cities" : ""}`;
  const location = guide === "denver" ? `the ${area}` : area;
  const title = `Best wings in ${location}${spots.length ? ` (${spotCount})` : ""} | ${siteConfig.title}`;
  const description = spots.length
    ? `Browse ${ratingCount} for Buffalo wings at ${spotCount} in ${location}. See photos, get directions and check when each spot was last rated.`
    : `Be the first to rate Buffalo wings in ${location}.`;
  const url = `${env.NEXT_PUBLIC_BASE_URL}${path}`;

  return (
    <>
      {/* Only the server supplies the inline script. Client transitions skip it. */}
      {!hydrated && <script suppressHydrationWarning>{guideVisitScript}</script>}
      <Layout wide>
        <NextSeo
          title={title}
          description={description}
          canonical={url}
          openGraph={{
            images: [{
              url: `${env.NEXT_PUBLIC_BASE_URL}/og-${guide}.jpg`,
              width: 1200,
              height: 630,
              type: "image/jpeg",
              alt: `${siteConfig.title} guide to the best wings in ${location}`,
            }],
          }}
        />
        <CarouselJsonLd urls={spots.map(({ id }) => `${env.NEXT_PUBLIC_BASE_URL}/spots/${id}`)} />
        <GuideResults key={guide} guide={guide} spots={spots} guideTitle={guideTitle} hydrated={hydrated} />
      </Layout>
    </>
  );
}

function GuideResults({ guide, spots, guideTitle, hydrated }: GuideProps & { guideTitle: string; hydrated: boolean }) {
  const { city, area } = cityGuides[guide];
  const router = useRouter();
  const pending = !hydrated || !router.isReady;
  const cityOnly = guide === "denver" && router.query.cityOnly === "1";
  const multipleRatings = router.query.multipleRatings === "1";

  async function changeFilters(cityOnly: boolean, multipleRatings: boolean) {
    trackVisit("engaged");
    const { pathname, search, hash } = window.location;
    const query = new URLSearchParams(search);
    query.set("cityOnly", cityOnly ? "1" : "0");
    query.set("multipleRatings", multipleRatings ? "1" : "0");
    const publicUrl = pathname + search;
    const options = { shallow: true, scroll: false };
    // Next treats a fragment change as a hash-only navigation and skips query updates.
    if (hash) {
      const cleared = await router.replace(publicUrl, undefined, options);
      if (!cleared) return;
    }
    await router.replace({ pathname, search: query.toString() }, publicUrl, options);
  }

  const results = spots.filter((spot) =>
    (!cityOnly || spot.city === city) && (!multipleRatings || spot.numWings >= 2)
  );
  const { spotCount, ratingCount } = counts(results);
  const mobileCount = results.filter((spot) => spot.venue?.mobile).length;
  const inDenver = results.filter((spot) => spot.city === city && !spot.venue?.mobile).length;
  const nearby = results.length - inDenver - mobileCount;
  const mapFilters = { city: cityOnly ? city : area, multipleRatings: multipleRatings || undefined };

  return (
    <div className="page-width py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="headline">Best wings in {city}{guide === "denver" && " and nearby cities"}</h1>
          <p className="mt-2 max-w-xl text-sm">
            {reviewerCoverage(spots)}
            {guide === "denver"
              ? `The Denver area includes all of Denver plus spots within ${denverRadiusMiles} miles of downtown Denver. `
              : "Some ratings are several years old. "}
            Check hours and menus before you go.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {guide === "denver" && (
              <Button type="button" disabled={pending} variant={cityOnly ? "default" : "outline"} aria-pressed={cityOnly}
                onClick={() => changeFilters(!cityOnly, multipleRatings)}>
                Denver only
              </Button>
            )}
            <Button type="button" disabled={pending} variant={multipleRatings ? "default" : "outline"} aria-pressed={multipleRatings}
              onClick={() => changeFilters(cityOnly, !multipleRatings)}>
              2+ ratings
            </Button>
          </div>
          <div role="status" className="mt-2 font-semibold">
            <p>{spotCount} · {ratingCount} · Highest scores first</p>
            {guide === "denver" && (
              <p className="text-sm">
                {inDenver} in Denver · {nearby} nearby{mobileCount > 0 && ` · ${mobileCount} mobile`}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-4">
          <Link className="punch dice" prefetch={false} href={{ pathname: "/map", query: {
            filters: JSON.stringify(mapFilters), sortBy: "rating",
          } }}>
            <Map aria-hidden="true" /> Show map
          </Link>
          <ShareLink kind="guide" title={guideTitle} pending={pending} />
          {mobileCount > 0 && <p className="mt-2 basis-full text-sm">Map shows fixed locations.</p>}
        </div>
      </div>
      {results.length ? <SpotGrid spots={results} guide /> : (
        <div className="grid justify-items-start gap-3">
          <p>No spots match these filters.</p>
          <Button type="button" disabled={pending} onClick={() => changeFilters(false, false)}>Reset filters</Button>
        </div>
      )}
    </div>
  );
}
