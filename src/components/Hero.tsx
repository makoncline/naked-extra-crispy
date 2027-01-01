import { ArrowDown, Dices } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { cityGuides } from "@/lib/cityGuides";
import { useRouter } from "next/router";
import { siteConfig } from "../siteConfig";
import { type RouterOutputs } from "../utils/trpc";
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
    <section>
      <div className="poster">
        <h1 className="poster-art">
          <span className="sr-only">{siteConfig.title}</span>
          <Image alt="" src={wordmark} preload unoptimized />
        </h1>
      </div>
      <div className="page-width poster-copy">
        <p>We rate Buffalo wings. Crispy skin, house sauce, and absolutely zero breading.</p>
        <div className="poster-actions">
          <a href="#search" className="punch">
            Find wings <ArrowDown aria-hidden="true" />
          </a>
          <button className="punch dice" disabled={!spots.length} onClick={roll}>
            <Dices aria-hidden="true" /> Wing roulette
          </button>
        </div>
        <nav className="city-guides" aria-label="Wing guides">
          <span>Wing guides</span>
          {Object.values(cityGuides).map(({ path, city }) => (
            <Link key={path} href={path}>{city}<span className="sr-only"> wing guide</span></Link>
          ))}
        </nav>
      </div>
    </section>
  );
};
