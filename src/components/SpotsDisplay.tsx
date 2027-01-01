import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Map, Plus } from "lucide-react";
import { type RouterOutputs } from "../utils/trpc";
import { useSpotSearch } from "../hooks/useSpotSearch";
import { trackVisit } from "@/lib/guideVisit";
import { ScrollToElement } from "./ScrollToElement";
import { SpotSearchForm } from "./SpotSearchForm";
import { SpotGrid } from "./SpotGrid";
import { Button } from "@/components/ui/button";

const MapDisplay = dynamic(() => import("./MapDisplay").then(({ MapDisplay }) => MapDisplay));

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
  const search = useSpotSearch({ spots, nearbyDistance: showMap ? "3" : "10" });
  const { filteredSpots, spotDistancesMap, numFilteredSpots } = search;
  const Heading = home ? "h2" : "h1";
  const openMap = () => {
    trackVisit("engaged");
    setShowMap(true);
  };

  if (showMap) {
    return <MapDisplay search={search} onHide={startWithMap ? undefined : () => setShowMap(false)} />;
  }

  return (
    <section>
      <div id="search" className="directory-title scroll-mt-6">
        <Heading className="headline">Wing spots</Heading>
        <span className="count" role="status">
          {numFilteredSpots}<span className="sr-only"> spots</span>
        </span>
        <button type="button" onClick={openMap}><Map /> Show map</button>
        <Link href="/spots/add"><Plus /> Add a spot</Link>
      </div>
      <SpotSearchForm search={search} />
      {(search.filters.highScore || search.filters.multipleRatings) && (
        <div className="mb-4 flex gap-2">
          {search.filters.highScore && <Button onClick={() => search.toggleRatingFilter("highScore")}>8+ score ×</Button>}
          {search.filters.multipleRatings && <Button onClick={() => search.toggleRatingFilter("multipleRatings")}>2+ ratings ×</Button>}
        </div>
      )}
      <ScrollToElement id="search" />
      <SpotGrid spots={filteredSpots} spotDistancesMap={spotDistancesMap} />
      {!numFilteredSpots && (
        <div className="grid justify-items-start gap-4">
          <p>No wing spots match this search.</p>
          <Button onClick={search.handleReset}>Reset search and filters</Button>
        </div>
      )}
    </section>
  );
};
