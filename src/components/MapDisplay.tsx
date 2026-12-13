import { useState } from "react";
import dynamic from "next/dynamic";
import { env } from "../env/client.mjs";
import { type useSpotSearch } from "../hooks/useSpotSearch";
import { SpotMap } from "./SpotMap";
import { GoogleMapsApiProvider } from "./GoogleMapsApiProvider";
import { SpotInfo } from "./SpotInfo";
import { RatingBadge } from "./RatingDisplay";
import { Button } from "@/components/ui/button";

const StateMap = dynamic(() => import("./StateMap"));
const hasStreetMap = Boolean(env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

export const MapDisplay = ({
  search,
}: {
  search: ReturnType<typeof useSpotSearch>;
}) => {
  const [streetMap, setStreetMap] = useState(hasStreetMap);
  const { filteredSpots, selectedSpot, userLocation } = search;

  return (
    <section id="map" className="mb-6 grid scroll-mt-4 gap-3">
      {hasStreetMap && (
        <Button variant="outline" className="w-fit" onClick={() => setStreetMap(!streetMap)}>
          {streetMap ? "Browse by state" : "Street map"}
        </Button>
      )}
      {streetMap ? (
        <>
          <GoogleMapsApiProvider>
            <SpotMap
              spots={filteredSpots}
              userLocation={userLocation ? {
                lat: userLocation.coords.latitude,
                lng: userLocation.coords.longitude,
              } : undefined}
              onSelectSpot={search.handleSelectSpot}
              selectedSpotId={search.selectedSpotId}
            />
          </GoogleMapsApiProvider>
          {selectedSpot && (
            <div className="flex items-start rounded-lg border-2 bg-card">
              <SpotInfo
                spot={selectedSpot}
                distance={search.spotDistancesMap?.[selectedSpot.id]?.display}
              />
              {!!selectedSpot.numWings && (
                <div className="mt-5 mr-4"><RatingBadge rating={selectedSpot.rating} /></div>
              )}
            </div>
          )}
        </>
      ) : <StateMap search={search} />}
    </section>
  );
};
