import { cityGuideFor, compareByRating, type CityGuideId } from "@/lib/cityGuides";
import { siteConfig } from "@/siteConfig";
import { createContextInner } from "./trpc/context";
import { appRouter } from "./trpc/router/_app";

export type GuideNote = { id: string; year: number; text: string; earlier: boolean };

function reviewExcerpt(review: string) {
  const text = review.trim().replace(/\s+/g, " ");
  const characters = Array.from(text);
  if (characters.length <= 140) return text;
  const end = characters.lastIndexOf(" ", 139);
  const excerpt = characters.slice(0, end < 0 ? 139 : end).join("");
  return excerpt.endsWith("…") || excerpt.endsWith("...") ? excerpt : excerpt + "…";
}

export async function getCityGuideProps(guide: CityGuideId) {
  const context = await createContextInner({ session: null });
  const caller = appRouter.createCaller(context);
  const ranked = (await caller.public.getAllSpots())
    .filter((spot) => cityGuideFor(spot) === guide)
    .sort(compareByRating);

  const ratings = await context.prisma.wing.findMany({
    where: { spotId: { in: ranked.map((spot) => spot.id) } },
    select: { spotId: true, userId: true, id: true, createdAt: true, review: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const bySpot = Map.groupBy(ratings, (rating) => rating.spotId);
  const spots = ranked.map((spot) => {
    const wings = bySpot.get(spot.id) ?? [];
    // A rating can change between the score and review queries.
    const reviewerCount = wings.length === spot.numWings
      ? new Set(wings.map((wing) => wing.userId)).size
      : null;
    const wing = wings.find(({ review }) => review.trim());
    const lastRatingYear = wings[0]?.createdAt.getUTCFullYear() ?? spot.lastRatingYear;
    const note: GuideNote | null = wing ? {
      id: wing.id,
      year: wing.createdAt.getUTCFullYear(),
      text: reviewExcerpt(wing.review),
      earlier: wing !== wings[0],
    } : null;
    return { ...spot, reviewerCount, lastRatingYear, note };
  });

  return { props: { guide, spots }, revalidate: siteConfig.revalidate };
}
