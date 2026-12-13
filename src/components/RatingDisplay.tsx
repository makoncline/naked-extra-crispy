import { Flame } from "lucide-react";
import { getRatingDescription } from "../lib/getRatingDescription";

export const RatingBadge = ({ rating }: { rating: number }) => (
  <span className="rating">
    <Flame fill="var(--hot)" aria-hidden="true" />
    {rating}<small>/10</small>
  </span>
);

export const RatingDisplay = ({ rating }: { rating: number }) => (
  <div className="flex flex-wrap items-center gap-4">
    <RatingBadge rating={rating} />
    <strong>{getRatingDescription(rating)}</strong>
  </div>
);
