import { ArrowDown, Dices } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/router";
import { siteConfig } from "../siteConfig";
import { type RouterOutputs } from "../utils/trpc";
import rooster from "../../public/rooster.webp";
import wordmark from "../../public/wordmark.webp";

export const Hero = ({
  spots = [],
}: {
  spots?: RouterOutputs["public"]["getAllSpots"];
}) => {
  const router = useRouter();
  const roll = () => {
    const spot = spots[Math.floor(Math.random() * spots.length)];
    if (spot) void router.push(`/spots/${spot.id}`);
  };

  return (
    <section className="poster">
      <div className="page-width poster-art">
        <h1>
          <span className="sr-only">{siteConfig.title}</span>
          <Image alt="" src={wordmark} preload unoptimized />
        </h1>
        <Image alt="" className="rooster" src={rooster} preload unoptimized />
        <div className="poster-copy">
          <p>We rate Buffalo wings. Crispy skin, house sauce, and absolutely zero breading.</p>
          <div className="poster-actions">
            <a href="#search" className="punch">
              Find wings <ArrowDown aria-hidden="true" />
            </a>
            <button className="punch dice" disabled={!spots.length} onClick={roll}>
              <Dices aria-hidden="true" /> Wing roulette
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
