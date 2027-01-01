import { trackVisit } from "@/lib/guideVisit";
import Link from "next/link";
import { ArrowUpRight, MapPin, Plus } from "lucide-react";
import { type RouterOutputs } from "../utils/trpc";

type Spot = RouterOutputs["public"]["getAllSpots"][number];

export const SpotInfo = ({
  spot,
  distance,
  showAddress,
}: {
  spot: Spot;
  distance?: string;
  showAddress?: boolean;
}) => {
  const { name, id, city, state, place, numWings } = spot;
  const location = [city, state, distance].filter(Boolean).join(", ");

  return (
    <div className="spot-info">
      <h3>
        <Link href={`/spots/${id}`} prefetch={false}>
          {name} <ArrowUpRight aria-hidden="true" />
        </Link>
      </h3>
      {place ? (
        <a
          onClick={() => trackVisit("maps")}
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name)}&query_place_id=${place.id}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${name} in Google Maps, ${location}`}
        >
          <MapPin size={16} /> {showAddress ? place.address?.split(",")[0] || "Open in Google Maps" : location}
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
