import { trackVisit } from "@/lib/guideVisit";
import Link from "next/link";
import React from "react";
import { useRouter } from "next/router";
import { Card } from "./Card";
import { ImageDisplay } from "./ImageDisplay";
import { RouterOutputs } from "../utils/trpc";
import { RatingDisplay } from "./RatingDisplay";
import { Button } from "@/components/ui/button";
import { ArrowDownUp, Link2, MapPin, RotateCcw } from "lucide-react";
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
  showSpotName = false,
}: {
  wings: RouterOutputs["public"]["getSpot"]["wings"];
  showSpotName?: boolean;
}) => {
  const router = useRouter();
  const sortQuery = Array.isArray(router.query.sort)
    ? router.query.sort[0]
    : router.query.sort;
  const reverseQuery = Array.isArray(router.query.reverse)
    ? router.query.reverse[0]
    : router.query.reverse;
  const showQuery = Array.isArray(router.query.show)
    ? router.query.show[0]
    : router.query.show;

  const sort: "date" | "rating" = sortQuery === "rating" ? "rating" : "date";
  const reverse = reverseQuery === "1" || reverseQuery === "true";
  const parsedShow = Number(showQuery);
  const show = Number.isFinite(parsedShow) && parsedShow > 0 ? parsedShow : 10;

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

      if (nextShow <= 10) {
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

  const sortedWings = [...wings]
    .sort((a, b) => {
      let value = 0;
      if (sort === "rating") {
        value = b.rating - a.rating;
      }
      if (sort === "date") {
        value = b.createdAt.valueOf() - a.createdAt.valueOf();
      }
      return reverse ? value * -1 : value;
    })
    .slice(0, show);
  const numWings = wings.length;

  const handleShowMore = () => {
    setUrlState({ show: show + 10 });
  };
  return (
    <section id="results" className="scroll-mt-6">
      {numWings > 1 && (
        <div className="mb-6 flex items-center gap-2">
          <strong className="mr-auto">{numWings} ratings</strong>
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
            onClick={() => setUrlState({ sort: "date", reverse: false, show: 10 })}
            aria-label="Reset sort order"
            size="icon"
            variant="secondary"
          >
            <RotateCcw />
          </Button>
        </div>
      )}
      <div className="grid gap-7">
        {sortedWings.map((wing) => (
          <Card key={wing.id} id={wing.id}>
            <ImageDisplay
              imageKeys={wing.images.map((image) => image.key)}
              name={wing.spot.name}
            />
            <Card.Body>
              {showSpotName && (
                <div>
                  <h2 className="font-[Anton] text-3xl uppercase">
                    <Link href={`/spots/${wing.spot.id}`}>{wing.spot.name}</Link>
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
                    {wing.spot.city}, {wing.spot.state}
                  </div>
                </div>
              )}
              <RatingDisplay rating={wing.rating} />
              {wing.review && <p className="leading-relaxed">{wing.review}</p>}
              <div className="mt-auto flex items-center justify-between border-t border-dashed pt-3 text-sm">
                <span className="text-muted-foreground">{formatDate(wing.createdAt)}</span>
                <Link
                  href={`/wings/${wing.id}`}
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
          <Button onClick={handleShowMore} size="lg">Show more ratings</Button>
        )}
      </div>
    </section>
  );
};
