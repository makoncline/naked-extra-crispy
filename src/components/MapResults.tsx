import { trackVisit } from "@/lib/guideVisit";
import { locationLabel, ScheduleLink } from "./SpotInfo";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Navigation } from "lucide-react";
import type { useSpotSearch } from "../hooks/useSpotSearch";
import { toCloudinaryUrl } from "../lib/cloudinary";
import type { RouterOutputs } from "../utils/trpc";
import basket from "../../public/mainWing.webp";
import { RatingBadge } from "./RatingDisplay";
import styles from "./MapResults.module.css";

type Spot = RouterOutputs["public"]["getAllSpots"][number];

const ratingCount = (count: number) =>
  `${count} ${count === 1 ? "rating" : "ratings"}`;

function Thumbnail({ spot, size }: { spot: Spot; size: number }) {
  const key = spot.images[0]?.key;
  const [failedKey, setFailedKey] = useState<string>();
  const image = key && key !== failedKey ? toCloudinaryUrl(key, size) : basket;

  return (
    <Image
      className={styles.photo}
      src={image}
      alt=""
      width={size}
      height={size}
      unoptimized
      onError={() => setFailedKey(key)}
    />
  );
}

export function MapSpotCard({
  spot,
  distance,
  onStep,
}: {
  spot: Spot;
  distance?: string;
  onStep?: (step: number) => void;
}) {
  const start = useRef<React.Touch | null>(null);
  const { id, name, city, state, numWings, place } = spot;
  const url = `/spots/${id}`;
  const destination = place && new URLSearchParams({
    api: "1",
    destination: `${place.name}, ${city}, ${state}`,
    destination_place_id: place.id,
  });

  return (
    <div className={styles.wrap}>
      <article
        className={styles.card}
        onTouchStart={(event) => {
          start.current = event.touches.length === 1 ? event.touches.item(0) : null;
        }}
        onTouchEnd={(event) => {
          const end = event.changedTouches[0];
          if (!start.current || !end) return;
          const dx = end.clientX - start.current.clientX;
          const dy = end.clientY - start.current.clientY;
          start.current = null;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            onStep?.(dx < 0 ? 1 : -1);
          }
        }}
      >
        <Thumbnail spot={spot} size={112} />
        <div className={styles.info} aria-live="polite" aria-atomic="true">
          <h3>
            <Link href={url} prefetch={false} title={name}>{name}</Link>
          </h3>
          <p>{locationLabel(spot)}{distance && ` · ${distance} away`}</p>
          {spot.venue?.note && <p>{spot.venue.note}</p>}
          <div className={styles.facts}>
            {numWings > 0 ? <RatingBadge rating={spot.rating} /> : <strong>Unrated</strong>}
            {ratingCount(numWings)}
          </div>
        </div>
        {onStep && (
          <>
            <button type="button" aria-label="Previous spot" onClick={() => onStep(-1)}>
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next spot" onClick={() => onStep(1)}>
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </>
        )}
        <div className={styles.actions}>
          <Link href={numWings ? `${url}#results` : `${url}/addWing`} prefetch={false}>
            {numWings ? "Read ratings" : "Add rating"}
          </Link>
          {spot.venue?.mobile && <ScheduleLink name={name} mobile={spot.venue.mobile} />}
          {destination && (
            <a onClick={() => trackVisit("maps")} href={`https://www.google.com/maps/dir/?${destination}`} target="_blank" rel="noreferrer">
              <Navigation size={16} aria-hidden="true" /> Directions
            </a>
          )}
        </div>
      </article>
    </div>
  );
}

export function MapSpotList({
  spots,
  selectedId,
  onSelect,
  distances,
  autoFocus,
}: {
  spots: Spot[];
  selectedId?: string;
  onSelect: (id: string) => void;
  distances: ReturnType<typeof useSpotSearch>["spotDistancesMap"];
  autoFocus: boolean;
}) {
  const selected = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = selected.current;
    const list = button?.parentElement;
    if (!button || !list || !autoFocus) return;
    list.scrollTop = button.offsetTop - (list.clientHeight - button.offsetHeight) / 2;
    button.focus({ preventScroll: true });
  }, [autoFocus]);

  return (
    <div className={styles.list} role="group" aria-label="Spots in view">
      {spots.map((spot) => {
        const active = spot.id === selectedId;
        const distance = distances?.[spot.id]?.display;
        return (
          <button
            key={spot.id}
            type="button"
            ref={active ? selected : undefined}
            aria-current={active}
            onClick={() => onSelect(spot.id)}
          >
            <Thumbnail spot={spot} size={54} />
            <span>
              {spot.name}
              <small>
                {locationLabel(spot)}{distance && ` · ${distance}`} · {ratingCount(spot.numWings)}
              </small>
              {spot.venue?.note && <small>{spot.venue.note}</small>}
            </span>
            <b>{spot.numWings ? `${spot.rating}/10` : "New"}</b>
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
