import getDistance from "geolib/es/getDistance";
import { convertMetersToMiles } from "./distance";

export const cityGuides = {
  denver: { city: "Denver", area: "Denver area", state: "CO", path: "/cities/co/denver" },
  nyc: { city: "New York City", area: "New York City", state: "NY", path: "/cities/ny/new-york-city" },
} as const;

export type CityGuideId = keyof typeof cityGuides;

const downtownDenver = { lat: 39.7392, lng: -104.9903 };
export const denverRadiusMiles = 15;

const nycCityNames = new Set([
  "New York", cityGuides.nyc.city, "Manhattan", "Brooklyn", "Queens",
  "Bronx", "The Bronx", "Staten Island",
]);

export function cityGuideFor(spot: {
  city: string;
  state: string;
  numWings: number;
  place?: { lat: number; lng: number } | null;
  venue?: { closed?: boolean; unlisted?: boolean; mobile?: { guide: CityGuideId } };
}): CityGuideId | undefined {
  if (spot.numWings < 1 || spot.venue?.closed || spot.venue?.unlisted) return;
  if (spot.venue?.mobile) return spot.venue.mobile.guide;
  if (spot.state === "CO") {
    if (spot.city === cityGuides.denver.city) return "denver";
    if (spot.place && convertMetersToMiles(getDistance(downtownDenver, spot.place)) <= denverRadiusMiles) {
      return "denver";
    }
  }
  if (spot.state === "NY" && nycCityNames.has(spot.city)) return "nyc";
}

type RatedSpot = { rating: number; numWings: number; name: string };

export function compareByRating(a: RatedSpot, b: RatedSpot) {
  return b.rating - a.rating || b.numWings - a.numWings || a.name.localeCompare(b.name, "en-US");
}
