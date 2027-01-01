import { z } from "zod";
import { cityGuides, type CityGuideId } from "./cityGuides";

const guides = Object.keys(cityGuides) as CityGuideId[];
const guidePaths = Object.fromEntries(guides.map((id) => [cityGuides[id].path, id]));
const campaignPattern = /^[a-z0-9_-]{1,40}$/i;
const campaign = z.string().regex(campaignPattern).toLowerCase();
export const visit = z.object({
  id: z.uuid(),
  landing: z.enum([...guides, "home", "spot", "spots", "addSpot", "wing", "ratings", "map", "other"]),
  campaign,
  source: z.enum([
    "google", "bing", "duckduckgo", "instagram", "reddit",
    "social", "ai", "referral", "direct", "unknown",
  ]).default("unknown"),
});
export const visitEvent = visit.extend({
  event: z.enum(["visit", "engaged", "share", "maps", "spotStart", "ratingStart", "formView", "photo"]),
}).strict();

const key = "guide-visit";

export type GuideVisit = z.infer<typeof visit>;
export type VisitSeedLanding = CityGuideId | "home" | "spots" | "ratings" | "spot" | "wing";
export type VisitEvent = z.infer<typeof visitEvent>["event"];

export function countsAsEngagement(event: VisitEvent | "spotSaved" | "saved", landing: GuideVisit["landing"]) {
  return event !== "visit" && !(event === "spotStart" && landing === "addSpot");
}

const storedVisit = visit.extend({
  expires: z.number(),
  sent: z.array(visitEvent.shape.event),
  page: visit.shape.landing.optional(),
});

function landingPage(path: string) {
  if (path === "/") return "home";
  if (path === "/spots") return "spots";
  if (path === "/spots/add") return "addSpot";
  if (path === "/ratings") return "ratings";
  if (path === "/map") return "map";
  if (/^\/spots\/[^/]+$/.test(path)) return "spot";
  if (/^\/wings\/[^/]+$/.test(path)) return "wing";
  return guidePaths[path];
}

function visitSource(): GuideVisit["source"] {
  if (!document.referrer) return "direct";
  try {
    const url = new URL(document.referrer);
    if (url.origin === window.location.origin || !["https:", "http:"].includes(url.protocol)) return "direct";
    const host = url.hostname.replace(/\.$/, "");
    if (host === "accounts.google.com") return "direct";
    const groups = [
      ["ai", ["chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com"]],
      ["google", ["google.com", "google.co.uk", "google.ca", "google.com.au", "google.de", "google.fr", "google.co.jp"]],
      ["bing", ["bing.com"]],
      ["duckduckgo", ["duckduckgo.com"]],
      ["instagram", ["instagram.com", "instagr.am"]],
      ["reddit", ["reddit.com", "redd.it"]],
      ["social", ["facebook.com", "fb.me", "x.com", "twitter.com", "t.co", "threads.net", "threads.com",
        "tiktok.com", "youtube.com", "linkedin.com", "pinterest.com", "bsky.app"]],
    ] as const;
    return groups.find(([, domains]) =>
      domains.some((domain) => host === domain || host.endsWith("." + domain))
    )?.[0] ?? "referral";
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
  const onVisible = {
    handleEvent() {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onVisible);
      if (window.location.pathname === pathname) callback();
    },
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => document.removeEventListener("visibilitychange", onVisible);
}

// This function also runs in the initial HTML. Keep its dependencies explicit.
function prepareVisit(
  page: GuideVisit["landing"],
  key: string,
  pattern: RegExp,
  source: typeof visitSource,
  validate?: (value: unknown) => z.infer<typeof storedVisit> | undefined,
  formVisit?: GuideVisit,
) {
  const params = new URLSearchParams(window.location.search);
  const tag = [params.get("c"), params.get("utm_campaign")]
    .find((value) => value && pattern.test(value))?.toLowerCase();
  const stored = sessionStorage.getItem(key);
  let raw;
  try {
    raw = stored && JSON.parse(stored);
  } catch {
    // Treat damaged storage as an empty session.
  }
  // The inline script runs before Zod loads. Older visits can omit source and page.
  if (!validate && raw && (
    typeof raw.id !== "string" || !raw.id || typeof raw.landing !== "string" || !raw.landing ||
    typeof raw.campaign !== "string" || !pattern.test(raw.campaign) ||
    !Number.isFinite(raw.expires) || !Array.isArray(raw.sent)
  )) raw = undefined;
  const previous: z.infer<typeof storedVisit> | undefined = validate ? validate(raw) : raw;
  const now = Date.now();
  const expires = now + 30 * 60_000;
  const resume = previous && now < previous.expires && (!tag || previous.campaign === tag);
  const data = formVisit ?? (resume ? previous : {
    id: crypto.randomUUID(),
    campaign: tag ?? "untagged",
    landing: page,
    source: source(),
    page,
    sent: [],
    expires,
  });
  // Before hydration, leave live sessions untouched. Only the hydrated tracker can send events.
  if (!validate && !resume) {
    sessionStorage.setItem(key, JSON.stringify(data));
  }
  return { previous, data, expires };
}

export function visitSeedScript(landing: VisitSeedLanding) {
  if (typeof window !== "undefined") return "";
  return `(${whenPageVisible})(() => {
    try {
      (${prepareVisit})(${JSON.stringify(landing)}, ${JSON.stringify(key)}, ${campaignPattern}, ${visitSource});
    } catch {}
  });`;
}

let lastPath: string | undefined;

export function trackVisit(event: VisitEvent, formVisit?: GuideVisit): GuideVisit | undefined {
  try {
    const { pathname } = window.location;
    const page = landingPage(pathname);
    const rating = /^\/spots\/[^/]+\/addWing$/.test(pathname);
    if (!page && !rating) return;
    if ((rating || page === "addSpot") && event === "visit" && !formVisit) return;
    if (document.visibilityState !== "visible") {
      whenPageVisible(() => trackVisit(event, formVisit));
      return;
    }

    const { previous, data: session, expires } = prepareVisit(
      page ?? "spot", key, campaignPattern, visitSource,
      (raw) => storedVisit.safeParse(raw).data, formVisit,
    );
    const data = visit.parse(session);
    const current = previous?.id === data.id ? previous : undefined;
    const sent = new Set(current?.sent);
    if (page && event === "visit") {
      const changed = current?.page && (lastPath ? lastPath !== pathname : current.page !== page);
      if (changed && page !== "home" && page !== "spots" && page !== "ratings") event = "engaged";
      lastPath = pathname;
    }
    const send = !sent.has(event);
    sent.add("visit").add(event);
    if (countsAsEngagement(event, data.landing)) sent.add("engaged");
    sessionStorage.setItem(key, JSON.stringify({
      ...data, page: page ?? current?.page, sent: [...sent], expires,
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
