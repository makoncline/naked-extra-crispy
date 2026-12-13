import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toCloudinaryUrl } from "../lib/cloudinary";
import basket from "../../public/mainWing.webp";

export const ImageDisplay = ({
  imageKeys,
  name,
  priority = false,
  spotId,
}: {
  imageKeys: string[];
  name?: string;
  priority?: boolean;
  spotId?: string;
}) => {
  const gallery = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = imageKeys.length;
  const move = (step: number) => {
    const track = gallery.current;
    if (track) track.scrollLeft = ((index + step + count) % count) * track.clientWidth;
  };

  return (
    <div className={spotId ? "gallery compact" : "gallery"}>
      <div
        className="photos"
        ref={gallery}
        onScroll={({ currentTarget: track }) => {
          setIndex(Math.round(track.scrollLeft / track.clientWidth));
        }}
      >
        {(count ? imageKeys : [null]).map((key, i) => {
          const photo = (
            <Image
              key={key}
              src={key ? toCloudinaryUrl(key, 400) : basket}
              alt={key ? `Wings${name ? " at " + name : ""}, photo ${i + 1}` : "No wing photo yet"}
              className={key ? undefined : "no-photo"}
              width={800}
              height={800}
              loading={i === 0 && priority ? "eager" : "lazy"}
              unoptimized
            />
          );
          return spotId ? (
            <Link
              key={key}
              href={`/spots/${spotId}`}
              aria-label={`View ${name}`}
              tabIndex={-1}
              prefetch={false}
            >
              {photo}
            </Link>
          ) : photo;
        })}
      </div>
      {count > 1 && (
        <div className="photo-controls">
          <button aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft /></button>
          <span aria-live="polite">{index + 1} / {count}</span>
          <button aria-label="Next photo" onClick={() => move(1)}><ChevronRight /></button>
        </div>
      )}
    </div>
  );
};
