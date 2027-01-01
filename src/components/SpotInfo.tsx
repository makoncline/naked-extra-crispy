import { cityGuideFor } from "@/lib/cityGuides";
import { trackVisit } from "@/lib/guideVisit";
import { streetAddress } from "@/lib/streetAddress";
import Link from "next/link";
import { ArrowUpRight, MapPin, Plus } from "lucide-react";
import { type RouterOutputs } from "../utils/trpc";

type Spot = RouterOutputs["public"]["getAllSpots"][number];

export const SpotInfo = ({
  spot,
  distance,
  guide,
}: {
  spot: Spot;
  distance?: string;
  guide?: boolean;
}) => {
  const { name, id, city, state, place, numWings } = spot;
  const location = [city, state, distance].filter(Boolean).join(", ");

  const street = guide && streetAddress(spot);
  const address = street && cityGuideFor(spot) === "nyc" ? `${street}, ${city}` : street || location;
  const directions = guide && place && new URLSearchParams({
    api: "1",
    destination: `${place.name}, ${city}, ${state}`,
    destination_place_id: place.id,
  });

  return (
    <div className="spot-info">
      <h3>
        <Link href={`/spots/${id}`} prefetch={false}>
          {name} <ArrowUpRight aria-hidden="true" />
        </Link>
      </h3>
      {guide && spot.lastRatingYear && (
        <p className="text-sm font-semibold">Last rated in {spot.lastRatingYear}</p>
      )}
      {place ? (
        <a
          onClick={() => trackVisit("maps")}
          href={directions
            ? `https://www.google.com/maps/dir/?${directions}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name)}&query_place_id=${place.id}`}
          target="_blank"
          rel="noreferrer"
          aria-label={guide
            ? `Directions to ${name} in Google Maps, ${address}`
            : `Open ${name} in Google Maps, ${location}`}
        >
          <MapPin size={16} aria-hidden="true" />
          {guide ? `Directions · ${address}` : location}
        </a>
      ) : <span>{location}</span>}
      <div className="spot-actions">
        <Link href={`/spots/${id}#results`} prefetch={false}>
          {numWings || "No"} {numWings === 1 ? "rating" : "ratings"}
        </Link>
        <Link href={`/spots/${id}/addWing`} prefetch={false}>
          <Plus size={16} /> Add rating
        </Link>
      </div>
    </div>
  );
};
