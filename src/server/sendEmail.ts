import { siteConfig } from "../siteConfig";
import { type Activity, formatActivityEmail } from "./activityEmail";

function emailEnabled() {
  if (process.env.NODE_ENV === "test" || process.env.GITHUB_ACTIONS === "true") return false;
  if (process.env.EMAILS_ENABLED !== undefined) return process.env.EMAILS_ENABLED === "true";
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production";
}

type Email = { subject: string; message: string; email?: string };

export async function sendEmail(params: Email | Activity) {
  if (!emailEnabled()) return;

  try {
    const email = "spot" in params ? formatActivityEmail(params) : params;
    const url = new URL(siteConfig.sendEmailUrl);
    url.search = new URLSearchParams(email).toString();
    // The relay takes both bodies in the URL. Keep only the full text for long reviews.
    if (url.href.length > 8000) url.searchParams.delete("html");
    await fetch(url.href);
  } catch {
    // Delivery failures must not undo a saved spot or rating.
  }
}
