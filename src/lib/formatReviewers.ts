export function formatReviewers(count: number) {
  return `${count} ${count === 1 ? "reviewer" : "reviewers"}`;
}
