import Link from "next/link";
import { useState } from "react";
import { Map, Plus } from "lucide-react";
import { type RouterOutputs } from "../utils/trpc";
import { useSpotSearch } from "../hooks/useSpotSearch";
import { ScrollToElement } from "./ScrollToElement";
import { SpotSearchForm } from "./SpotSearchForm";
import { MapDisplay } from "./MapDisplay";
import { ImageDisplay } from "./ImageDisplay";
import { SpotInfo } from "./SpotInfo";
import { RatingBadge } from "./RatingDisplay";
import { Button } from "@/components/ui/button";

export const SpotsDisplay = ({
  spots = [],
  startWithMap = false,
  home = false,
}: {
  spots?: RouterOutputs["public"]["getAllSpots"];
  startWithMap?: boolean;
  home?: boolean;
}) => {
  const [showMap, setShowMap] = useState(startWithMap);
  const search = useSpotSearch({ spots });
  const { filteredSpots, spotDistancesMap, numFilteredSpots } = search;
  const Heading = home ? "h2" : "h1";

  return (
    <section>
      <div id="search" className="directory-title scroll-mt-6">
        <Heading className="headline">{startWithMap ? "Wing map" : "Wing spots"}</Heading>
        <span className="count" role="status">
          {numFilteredSpots}<span className="sr-only"> spots</span>
        </span>
        {!startWithMap && (
          <button
            type="button"
            aria-expanded={showMap}
            onClick={() => setShowMap(!showMap)}
          >
            <Map /> {showMap ? "Hide map" : "Show map"}
          </button>
        )}
        <Link href="/spots/add"><Plus /> Add a spot</Link>
      </div>
      <SpotSearchForm search={search} />
      {showMap && <MapDisplay search={search} />}
      <ScrollToElement id="search" />
      <div id="results" className="spot-grid">
        {filteredSpots.map((spot) => (
          <article key={spot.id} id={spot.id} className="spot">
            <div className="relative">
              <ImageDisplay
                imageKeys={spot.images.map((image) => image.key)}
                name={spot.name}
                spotId={spot.id}
              />
              {!!spot.numWings && <RatingBadge rating={spot.rating} />}
            </div>
            <SpotInfo spot={spot} distance={spotDistancesMap?.[spot.id]?.display} />
          </article>
        ))}
      </div>
      {!numFilteredSpots && (
        <div className="grid justify-items-start gap-4">
          <p>No wing spots match this search.</p>
          <Button onClick={search.handleReset}>Reset search and filters</Button>
        </div>
      )}
    </section>
  );
};
