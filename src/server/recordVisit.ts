import type { PrismaClient } from "@prisma/client";
import type { GuideVisit, VisitEvent } from "../lib/guideVisit";

export function recordVisit(
  prisma: PrismaClient,
  { id, landing, campaign, source }: GuideVisit,
  event: VisitEvent | "saved",
) {
  const now = new Date().toISOString();
  const form = event === "formView" || event === "saved";
  // A keepalive action can arrive before the initial visit. Preserve each first timestamp atomically.
  return prisma.$executeRaw`
    INSERT INTO GuideVisit (id, landing, campaign, source, engaged, share, maps, ratingStart, formView, photo, saved)
    VALUES (
      ${id}, ${landing}, ${campaign}, ${source},
      ${event === "visit" ? null : now}, ${event === "share" ? now : null}, ${event === "maps" ? now : null},
      ${event === "ratingStart" || form ? now : null}, ${form ? now : null},
      ${event === "photo" ? now : null}, ${event === "saved" ? now : null}
    )
    ON CONFLICT(id) DO UPDATE SET
      engaged = COALESCE(engaged, excluded.engaged),
      share = COALESCE(share, excluded.share),
      maps = COALESCE(maps, excluded.maps),
      ratingStart = COALESCE(ratingStart, excluded.ratingStart),
      formView = COALESCE(formView, excluded.formView),
      photo = COALESCE(photo, excluded.photo),
      saved = COALESCE(saved, excluded.saved)
  `;
}
