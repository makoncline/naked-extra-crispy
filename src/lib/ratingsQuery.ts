import type { NextRouter } from "next/router";

export const ratingsPageSize = 10;
export const maxRatingsBatch = 100;

export function ratingsQuery(query: NextRouter["query"]) {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const sort: "date" | "rating" = first(query.sort) === "rating" ? "rating" : "date";
  const reverse = first(query.reverse);
  const show = Number(first(query.show));
  return {
    sort,
    reverse: reverse === "1" || reverse === "true",
    show: Number.isSafeInteger(show) && show > 0 ? show : ratingsPageSize,
  };
}
