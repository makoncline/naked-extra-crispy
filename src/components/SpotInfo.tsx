import { cityGuides } from "@/lib/cityGuides";
import { formatReviewers } from "@/lib/formatReviewers";
import { trackVisit } from "@/lib/guideVisit";
import { streetAddress } from "@/lib/streetAddress";
import type { GuideNote } from "@/server/cityGuide";
import Link from "next/link";
import { ArrowUpRight, MapPin, Plus } from "lucide-react";
import { type RouterOutputs } from "../utils/trpc";

export type SpotCard = RouterOutputs["public"]["getAllSpots"][number] & {
  note?: GuideNote | null;
  reviewerCount?: number | null;
};

type Venue = NonNullable<SpotCard["venue"]>;
type Mobile = NonNullable<Venue["mobile"]>;
type TruckProps = { name: string; mobile: Mobile };

export function VenueNote({ venue }: { venue?: Venue }) {
  const note = venue?.note ?? (venue?.closed ? "This location has closed." : undefined);
  if (!note) return null;
  return <p className="border-l-4 border-(--hot) pl-3 text-sm font-semibold wrap-anywhere">{note}</p>;
}

export function mobileLabel(mobile: Mobile) {
  return `Mobile · ${mobile.area}`;
}

export function locationLabel({ venue, city, state }: Pick<SpotCard, "venue" | "city" | "state">) {
  return venue?.mobile ? mobileLabel(venue.mobile) : `${city}, ${state}`;
}

export function ScheduleLink({ name, mobile }: TruckProps) {
  return (
    <a
      href={mobile.schedule}
      onClick={() => trackVisit("engaged")}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-1 font-bold underline"
    >
      Check schedule<span className="sr-only"> for {name}</span>
      <ArrowUpRight size={16} aria-hidden="true" />
    </a>
  );
}

export function TruckSchedule({ name, mobile }: TruckProps) {
  return (
    <div>
      <p>{mobileLabel(mobile)} · Locations vary</p>
      <ScheduleLink name={name} mobile={mobile} />
    </div>
  );
}

function GuideReview({ note, lastRatingYear }: SpotCard) {
  if (!lastRatingYear) return null;
  const date = `Last rated in ${lastRatingYear}`;
  if (!note) return <p className="text-sm font-semibold">{date}</p>;

  const label = note.year !== lastRatingYear
    ? `Read ${note.year} review`
    : note.earlier ? "Earlier review" : "Read review";
  return (
    <div className="max-w-full border-l-4 border-(--hot) pl-3">
      <Link href={`/wings/${encodeURIComponent(note.id)}`} prefetch={false} className="flex-col">
        <blockquote className="self-start wrap-anywhere">“{note.text}”</blockquote>
        <span className="self-start text-sm font-semibold">
          <span className="underline">{label}</span> · {date}
        </span>
      </Link>
    </div>
  );
}

export const SpotInfo = ({
  spot,
  distance,
  guide,
}: {
  spot: SpotCard;
  distance?: string;
  guide?: boolean;
}) => {
  const { name, id, city, state, place, numWings, reviewerCount } = spot;
  const showReviewers = guide && numWings > 1 && reviewerCount != null;
  const mobile = spot.venue?.mobile;
  const location = [city, state, distance].filter(Boolean).join(", ");

  const street = guide && streetAddress(spot);
  const address = street && city && city !== cityGuides.denver.city ? `${street}, ${city}` : street || location;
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
      {guide && <GuideReview {...spot} />}
      <VenueNote venue={spot.venue} />
      {mobile ? (
        <TruckSchedule name={name} mobile={mobile} />
      ) : place ? (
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
      <div className={showReviewers ? "spot-actions with-reviewers" : "spot-actions"}>
        <Link href={`/spots/${id}#results`} prefetch={false}>
          {numWings || "No"} {numWings === 1 ? "rating" : "ratings"}
          {showReviewers && <span> from {formatReviewers(reviewerCount)}</span>}
        </Link>
        <Link href={`/spots/${id}/addWing`} prefetch={false}>
          <Plus size={16} /> Add rating
        </Link>
      </div>
    </div>
  );
};
