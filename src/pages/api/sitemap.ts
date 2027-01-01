import type { NextApiRequest, NextApiResponse } from "next";
import { cityGuides } from "@/lib/cityGuides";
import { prisma } from "../../server/db/client";
import { isInactiveSpot } from "../../server/venueDetails";
import { env } from "../../env/server.mjs";

function getSitemapEntry(path: string, lastmod?: Date) {
  const date = lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : "";
  return `<url><loc>${env.NEXT_PUBLIC_BASE_URL}${path}</loc>${date}</url>`;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const entries = [
    getSitemapEntry("/"),
    getSitemapEntry("/map"),
    getSitemapEntry("/ratings"),
    ...Object.values(cityGuides).map(({ path }) => getSitemapEntry(path)),
  ];
  const spots = await prisma.spot.findMany({
    where: { wings: { some: {} } },
    select: {
      id: true,
      updatedAt: true,
      wings: { select: { id: true, updatedAt: true } },
    },
  });
  for (const spot of spots) {
    if (isInactiveSpot(spot.id)) continue;
    let lastmod = spot.updatedAt;
    for (const wing of spot.wings) {
      if (wing.updatedAt > lastmod) lastmod = wing.updatedAt;
      entries.push(getSitemapEntry(`/wings/${encodeURIComponent(wing.id)}`, wing.updatedAt));
    }
    entries.push(getSitemapEntry(`/spots/${encodeURIComponent(spot.id)}`, lastmod));
  }

  res.setHeader("Content-Type", "text/xml");
  res.setHeader("Cache-Control", "stale-while-revalidate, s-maxage=3600");
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${entries.join("\n  ")}
</urlset>`);
}
