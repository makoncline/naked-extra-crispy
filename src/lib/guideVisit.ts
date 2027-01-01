import { z } from "zod";
import { cityGuides, type CityGuideId } from "./cityGuides";

const guides = Object.keys(cityGuides) as CityGuideId[];
const campaign = z.string().regex(/^[a-z0-9_-]{1,40}$/i).toLowerCase();
export const visit = z.object({
  id: z.uuid(),
  landing: z.enum([...guides, "home", "spot", "spots", "wing", "ratings", "map", "other"]),
  campaign,
  source: z.enum([
    "google", "bing", "duckduckgo", "instagram", "reddit",
    "social", "ai", "referral", "direct", "unknown",
  ]).default("unknown"),
});
export const visitEvent = visit.extend({
  event: z.enum(["visit", "engaged", "share", "maps", "ratingStart", "formView", "photo"]),
}).strict();

const key = "guide-visit";

export type GuideVisit = z.infer<typeof visit>;
export type VisitEvent = z.infer<typeof visitEvent>["event"];
const storedVisit = visit.extend({
  expires: z.number(),
  sent: z.array(visitEvent.shape.event),
  page: visit.shape.landing.optional(),
});

function landingPage(path: string) {
  if (path === "/") return "home";
  if (path === "/spots") return "spots";
  if (path === "/ratings") return "ratings";
  if (path === "/map") return "map";
  if (path !== "/spots/add" && /^\/spots\/[^/]+$/.test(path)) return "spot";
  if (/^\/wings\/[^/]+$/.test(path)) return "wing";
  return guides.find((id) => cityGuides[id].path === path);
}

function visitSource(): GuideVisit["source"] {
  if (!document.referrer) return "direct";
  try {
    const url = new URL(document.referrer);
    if (url.origin === window.location.origin || !["https:", "http:"].includes(url.protocol)) return "direct";
    const host = url.hostname.replace(/\.$/, "");
    const matches = (...domains: string[]) =>
      domains.some((domain) => host === domain || host.endsWith("." + domain));
    if (host === "accounts.google.com") return "direct";
    if (matches("chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com")) return "ai";
    if (matches("google.com", "google.co.uk", "google.ca", "google.com.au", "google.de", "google.fr", "google.co.jp")) return "google";
    if (matches("bing.com")) return "bing";
    if (matches("duckduckgo.com")) return "duckduckgo";
    if (matches("instagram.com", "instagr.am")) return "instagram";
    if (matches("reddit.com", "redd.it")) return "reddit";
    if (matches("facebook.com", "fb.me", "x.com", "twitter.com", "t.co", "threads.net", "threads.com",
      "tiktok.com", "youtube.com", "linkedin.com", "pinterest.com", "bsky.app")) return "social";
    return "referral";
  } catch {
    return "direct";
  }
}

export function whenPageVisible(callback: () => void) {
  if (document.visibilityState === "visible") {
    callback();
    return;
  }

  const pathname = window.location.pathname;
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", onVisible);
    if (window.location.pathname === pathname) callback();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => document.removeEventListener("visibilitychange", onVisible);
}

let lastPath: string | undefined;

export function trackVisit(event: VisitEvent, formVisit?: GuideVisit): GuideVisit | undefined {
  try {
    const { pathname, search } = window.location;
    const page = landingPage(pathname);
    const rating = /^\/spots\/[^/]+\/addWing$/.test(pathname);
    if (!page && !rating) return;
    if (rating && event === "visit" && !formVisit) return;
    if (document.visibilityState !== "visible") {
      whenPageVisible(() => trackVisit(event, formVisit));
      return;
    }

    const params = new URLSearchParams(search);
    const tag = campaign.safeParse(params.get("c")).data
      ?? campaign.safeParse(params.get("utm_campaign")).data;
    const previous = storedVisit.safeParse(JSON.parse(sessionStorage.getItem(key) || "null")).data;
    const resume = previous && Date.now() < previous.expires && (!tag || previous.campaign === tag);
    const data = formVisit ?? (resume ? visit.parse(previous) : {
      id: crypto.randomUUID(),
      campaign: tag ?? "untagged",
      landing: page ?? "spot",
      source: visitSource(),
    });
    const current = previous?.id === data.id ? previous : undefined;
    const sent = new Set(current?.sent);
    if (page && event === "visit") {
      const changed = current?.page && (lastPath ? lastPath !== pathname : current.page !== page);
      if (changed && page !== "home" && page !== "spots" && page !== "ratings") event = "engaged";
      lastPath = pathname;
    }
    const send = !sent.has(event);
    sent.add("visit").add(event);
    if (event !== "visit") sent.add("engaged");
    sessionStorage.setItem(key, JSON.stringify({
      ...data, page: page ?? current?.page, sent: [...sent], expires: Date.now() + 30 * 60_000,
    }));
    if (send) {
      void fetch("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, event }),
        referrerPolicy: "no-referrer",
        keepalive: true,
      }).catch(() => {});
    }
    return data;
  } catch {
    // Storage may be blocked by the browser.
    return undefined;
  }
}
