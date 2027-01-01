import { cityGuideFor, compareByRating, type CityGuideId } from "@/lib/cityGuides";
import { siteConfig } from "@/siteConfig";
import { createContextInner } from "./trpc/context";
import { appRouter } from "./trpc/router/_app";

export async function getCityGuideProps(guide: CityGuideId) {
  const caller = appRouter.createCaller(await createContextInner({ session: null }));
  const spots = (await caller.public.getAllSpots())
    .filter((spot) => cityGuideFor(spot) === guide)
    .sort(compareByRating);

  return { props: { guide, spots }, revalidate: siteConfig.revalidate };
}
