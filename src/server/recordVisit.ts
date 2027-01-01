import type { PrismaClient } from "@prisma/client";
import { countsAsEngagement, type GuideVisit, type VisitEvent } from "../lib/guideVisit";

export function recordVisit(
  prisma: PrismaClient,
  { id, landing, campaign, source }: GuideVisit,
  event: VisitEvent | "saved" | "spotSaved",
) {
  const now = new Date().toISOString();
  const form = event === "formView" || event === "saved";
  // A keepalive action can arrive before the initial visit. Preserve each first timestamp atomically.
  return prisma.$executeRaw`
    INSERT INTO GuideVisit (
      id, landing, campaign, source, engaged, share, maps, ratingStart, formView, photo, saved, spotStart, spotSaved
    )
    VALUES (
      ${id}, ${landing}, ${campaign}, ${source},
      ${countsAsEngagement(event, landing) ? now : null}, ${event === "share" ? now : null}, ${event === "maps" ? now : null},
      ${event === "ratingStart" || form ? now : null}, ${form ? now : null},
      ${event === "photo" ? now : null}, ${event === "saved" ? now : null},
      ${event === "spotStart" || event === "spotSaved" ? now : null}, ${event === "spotSaved" ? now : null}
    )
    ON CONFLICT(id) DO UPDATE SET
      engaged = COALESCE(engaged, excluded.engaged),
      share = COALESCE(share, excluded.share),
      maps = COALESCE(maps, excluded.maps),
      ratingStart = COALESCE(ratingStart, excluded.ratingStart),
      formView = COALESCE(formView, excluded.formView),
      photo = COALESCE(photo, excluded.photo),
      saved = COALESCE(saved, excluded.saved),
      spotStart = COALESCE(spotStart, excluded.spotStart),
      spotSaved = COALESCE(spotSaved, excluded.spotSaved)
  `;
}
