import { siteConfig } from "../siteConfig";

function emailEnabled() {
  if (process.env.NODE_ENV === "test" || process.env.GITHUB_ACTIONS === "true") return false;
  if (process.env.EMAILS_ENABLED !== undefined) return process.env.EMAILS_ENABLED === "true";
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production";
}

export async function sendEmail(params: { subject: string; message: string; email?: string }) {
  if (!emailEnabled()) return;

  const query = new URLSearchParams(params);
  await fetch(`${siteConfig.sendEmailUrl}?${query}`).catch(() => {
    // Delivery failures must not undo a saved spot or rating.
  });
}
