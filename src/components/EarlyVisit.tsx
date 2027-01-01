import { useSyncExternalStore } from "react";
import { visitSeedScript, type VisitSeedLanding } from "@/lib/guideVisit";

const subscribe = () => () => {};

export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function EarlyVisit({ landing }: { landing: VisitSeedLanding }) {
  const hydrated = useHydrated();
  if (hydrated) return null;
  return <script suppressHydrationWarning>{visitSeedScript(landing)}</script>;
}
