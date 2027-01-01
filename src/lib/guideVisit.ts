import { z } from "zod";
import { cityGuides } from "./cityGuides";

const campaign = z.string().regex(/^[a-z0-9_-]{1,40}$/);
export const visit = z.object({
  id: z.uuid(),
  landing: z.enum(["denver", "nyc", "home", "spot", "other"]),
  campaign,
});
export const visitEvent = visit.extend({
  event: z.enum(["visit", "maps", "ratingStart", "formView", "photo"]),
});

const key = "guide-visit";

export type GuideVisit = z.infer<typeof visit>;
type Event = z.infer<typeof visitEvent>["event"];
const storedVisit = visit.extend({
  expires: z.number(),
  sent: z.array(visitEvent.shape.event),
});

function landingPage(path: string) {
  if (path === cityGuides.denver.path) return "denver";
  if (path === cityGuides.nyc.path) return "nyc";
  if (path === "/") return "home";
  if (path.startsWith("/spots/")) return "spot";
  return "other";
}

export function trackVisit(event: Event, formVisit?: GuideVisit): GuideVisit | undefined {
  try {
    const { pathname, search } = window.location;
    const tag = campaign.safeParse(new URLSearchParams(search).get("c")).data;
    const previous = storedVisit.safeParse(JSON.parse(sessionStorage.getItem(key) || "null")).data;
    const resume = previous && Date.now() < previous.expires && (!tag || previous.campaign === tag);
    const data = formVisit ?? (resume ? visit.parse(previous) : {
      id: crypto.randomUUID(),
      campaign: tag ?? "untagged",
      landing: landingPage(pathname),
    });
    const sent = new Set(previous?.id === data.id ? previous.sent : []);
    const send = !sent.has(event);
    sent.add("visit").add(event);
    sessionStorage.setItem(key, JSON.stringify({
      ...data, sent: [...sent], expires: Date.now() + 30 * 60_000,
    }));
    if (send) {
      void fetch("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, event }),
        keepalive: true,
      }).catch(() => {});
    }
    return data;
  } catch {
    // Storage may be blocked by the browser.
    return undefined;
  }
}
