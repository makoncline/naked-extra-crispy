import type { useSpotSearch } from "../hooks/useSpotSearch";
import { ImageDisplay } from "./ImageDisplay";
import { SpotInfo, type SpotCard } from "./SpotInfo";
import { RatingBadge } from "./RatingDisplay";

export const SpotGrid = ({ spots, spotDistancesMap, guide }: {
  spots: SpotCard[];
  guide?: boolean;
  spotDistancesMap?: ReturnType<typeof useSpotSearch>["spotDistancesMap"];
}) => (
  <div id="results" className="spot-grid">
    {spots.map((spot, index) => (
      <article key={spot.id} id={spot.id} className="spot">
        <div className="relative">
          <ImageDisplay
            imageKeys={spot.images.map((image) => image.key)}
            name={spot.name}
            spotId={spot.id}
            priority={index === 0}
          />
          {!!spot.numWings && <RatingBadge rating={spot.rating} />}
        </div>
        <SpotInfo spot={spot} guide={guide} distance={spotDistancesMap?.[spot.id]?.display} />
      </article>
    ))}
  </div>
);
