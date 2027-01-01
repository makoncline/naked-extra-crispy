export const cityGuides = {
  denver: { city: "Denver", state: "CO", path: "/cities/co/denver" },
  nyc: { city: "New York City", state: "NY", path: "/cities/ny/new-york-city" },
} as const;

export type CityGuideId = keyof typeof cityGuides;

const nycCityNames = new Set([
  "New York", cityGuides.nyc.city, "Manhattan", "Brooklyn", "Queens",
  "Bronx", "The Bronx", "Staten Island",
]);

export function cityGuideFor(spot: { city: string; state: string; numWings: number }): CityGuideId | undefined {
  if (spot.numWings < 1) return;
  if (spot.state === "CO" && spot.city === "Denver") return "denver";
  if (spot.state === "NY" && nycCityNames.has(spot.city)) return "nyc";
}

type RatedSpot = { rating: number; numWings: number; name: string };

export function compareByRating(a: RatedSpot, b: RatedSpot) {
  return b.rating - a.rating || b.numWings - a.numWings || a.name.localeCompare(b.name, "en-US");
}
