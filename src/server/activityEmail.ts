import type { Spot, User, Wing } from "@prisma/client";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { env } from "../env/server.mjs";

export type Activity = {
  spot: Pick<Spot, "id" | "name" | "city" | "state">;
  user: Pick<User, "name" | "email">;
  address?: string;
  wing?: Pick<Wing, "id" | "rating" | "review">;
};

export function formatActivityEmail({ spot, user, address, wing }: Activity) {
  const author = user.name?.trim() || user.email || "Someone";
  const city = `${spot.city}, ${spot.state}`;
  const location = address?.trim() || city;
  const title = wing ? `${wing.rating}/10 at ${spot.name}` : `New spot · ${spot.name}`;
  const summary = wing
    ? `${author} rated ${spot.name} ${wing.rating}/10.`
    : `${author} added ${spot.name}.`;
  const review = wing?.review.trim();
  const path = wing ? `/wings/${wing.id}` : `/spots/${spot.id}`;
  const url = new URL(path, env.NEXT_PUBLIC_BASE_URL).href;

  return {
    subject: `${title} · ${city}`.replace(/\s+/g, " ").trim(),
    message: [`${summary}\n${location}`, review, url].filter(Boolean).join("\n\n"),
    html: renderToStaticMarkup(
      h("div", { style: { lineHeight: 1.5 } },
        h("strong", null, summary),
        h("div", null, location),
        review && h("p", { style: { whiteSpace: "pre-wrap" } }, review),
        h("p", null, h("a", { href: url }, wing ? "View rating and photos" : "View spot"))
      )
    ),
  };
}
