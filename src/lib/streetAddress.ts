export function streetAddress({ name, place }: {
  name: string;
  place: { name: string; address: string | null } | null;
}) {
  if (!place?.address) return "";
  const [first = "", second = ""] = place.address.split(",", 2).map((part) => part.trim());
  return first === name || first === place.name ? second : first;
}
