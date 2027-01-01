import { trackVisit } from "@/lib/guideVisit";
import { locationLabel, VenueNote } from "./SpotInfo";
import Link from "next/link";
import React from "react";
import { useRouter } from "next/router";
import { Card } from "./Card";
import { ImageDisplay } from "./ImageDisplay";
import type { RouterOutputs } from "../utils/trpc";
import { RatingDisplay } from "./RatingDisplay";
import { Button } from "@/components/ui/button";
import { ArrowDownUp, Link2, MapPin, RotateCcw } from "lucide-react";
import { ratingsPageSize, ratingsQuery } from "@/lib/ratingsQuery";
import { formatDate } from "@/lib/formatDate";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const WingsDisplay = ({
  wings,
  directory,
  reviewers,
}: {
  wings: RouterOutputs["public"]["getRatings"]["wings"];
  directory?: { total: number; loading: boolean };
  reviewers?: string;
}) => {
  const router = useRouter();
  const { sort, reverse, show } = ratingsQuery(router.query);

  const setUrlState = React.useCallback(
    (next: Partial<{ sort: "date" | "rating"; reverse: boolean; show: number }>) => {
      const nextSort = next.sort ?? sort;
      const nextReverse = next.reverse ?? reverse;
      const nextShow = next.show ?? show;
      const nextQuery = { ...router.query };

      if (nextSort === "date") {
        delete nextQuery.sort;
      } else {
        nextQuery.sort = nextSort;
      }

      if (!nextReverse) {
        delete nextQuery.reverse;
      } else {
        nextQuery.reverse = "1";
      }

      if (nextShow === ratingsPageSize) {
        delete nextQuery.show;
      } else {
        nextQuery.show = String(nextShow);
      }

      void router.replace(
        {
          query: nextQuery,
        },
        undefined,
        { shallow: true, scroll: false }
      );
    },
    [reverse, router, show, sort]
  );

  const sortedWings = directory
    ? wings
    : [...wings].sort((a, b) => {
        const value = sort === "rating"
          ? b.rating - a.rating
          : b.createdAt.valueOf() - a.createdAt.valueOf();
        return reverse ? -value : value;
      });
  const numWings = directory?.total ?? wings.length;

  const handleShowMore = () => {
    if (!directory?.loading) setUrlState({ show: show + ratingsPageSize });
  };
  return (
    <section id="results" className="scroll-mt-6" aria-busy={directory?.loading}>
      {numWings > 1 && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <strong className={reviewers ? "mr-auto basis-full sm:basis-auto" : "mr-auto"}>
            {numWings} ratings{reviewers && ` from ${reviewers}`}
          </strong>
          <Select
            value={sort}
            onValueChange={(value) => setUrlState({ sort: value as "date" | "rating" })}
          >
            <SelectTrigger id="sort" aria-label="Sort by" className="border-2 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rating">{reverse ? "Lowest rated" : "Top rated"}</SelectItem>
              <SelectItem value="date">{reverse ? "Oldest" : "Newest"}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            onClick={() => setUrlState({ reverse: !reverse })}
            aria-label="Reverse sort order"
            size="icon"
          >
            <ArrowDownUp />
          </Button>
          <Button
            onClick={() => setUrlState({ sort: "date", reverse: false, show: ratingsPageSize })}
            aria-label="Reset sort order"
            size="icon"
            variant="secondary"
          >
            <RotateCcw />
          </Button>
        </div>
      )}
      <div className="grid gap-7">
        {sortedWings.slice(0, show).map((wing, index) => (
          <Card key={wing.id} id={wing.id}>
            <ImageDisplay
              imageKeys={wing.images.map((image) => image.key)}
              name={wing.spot.name}
              priority={!!directory && index === 0}
            />
            <Card.Body>
              {directory && (
                <div>
                  <h2 className="font-[Anton] text-3xl uppercase">
                    <Link href={`/spots/${wing.spot.id}`} prefetch={false}>
                      {wing.spot.name}
                    </Link>
                  </h2>
                  <div className="mt-2 flex items-center gap-2 text-muted-foreground">
                    {wing.spot.place && (
                      <a
                        onClick={() => trackVisit("maps")}
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(wing.spot.place.name)}&query_place_id=${wing.spot.place.id}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${wing.spot.name} in Google Maps`}
                      >
                        <MapPin className="size-5 text-destructive" />
                      </a>
                    )}
                    {locationLabel(wing.spot)}
                  </div>
                  <VenueNote venue={wing.spot.venue} />
                </div>
              )}
              <RatingDisplay rating={wing.rating} />
              {wing.review && <p className="leading-relaxed">{wing.review}</p>}
              <div className="mt-auto flex items-center justify-between border-t border-dashed pt-3 text-sm">
                <span className="text-muted-foreground">{formatDate(wing.createdAt)}</span>
                <Link
                  href={`/wings/${wing.id}`}
                  prefetch={false}
                  aria-label="View rating permalink"
                  className="flex items-center gap-2 font-bold"
                >
                  <Link2 size={18} /> View rating
                </Link>
              </div>
            </Card.Body>
          </Card>
        ))}
        {!numWings && <p>No ratings yet. Be the first to rate these wings.</p>}
        {numWings > show && (
          <Button onClick={handleShowMore} aria-disabled={directory?.loading} size="lg">
            Show more ratings
          </Button>
        )}
      </div>
    </section>
  );
};
