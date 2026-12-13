import { siteConfig } from "../siteConfig";

export async function sendEmail(params: { subject: string; message: string; email?: string }) {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DISABLE_EMAILS === "true") return;

  // Next can run a production build against the local Playwright database.
  if (typeof window === "undefined" && process.env.TURSO_DATABASE_URL?.startsWith("file:")) return;

  const query = new URLSearchParams(params);
  await fetch(`${siteConfig.sendEmailUrl}?${query}`).catch(() => {
    // Delivery failures must not undo a saved spot or rating.
  });
}
