import React from "react";
import { env } from "../env/client.mjs";
import Script from "next/script";

const GoogleMapsApiContext = React.createContext<{
  isGoogleMapsApiReady: boolean;
} | null>(null);

declare global {
  interface Window {
    initMap?: () => void;
    gm_authFailure?: () => void;
  }
}

// next/script keeps the script across page changes, so its callbacks must outlive the provider.
type MapsStatus = "loading" | "ready" | "error";
let mapsStatus: MapsStatus = "loading";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setMapsStatus(status: MapsStatus) {
  if (mapsStatus === "error" || mapsStatus === status) return;
  mapsStatus = status;
  for (const listener of listeners) listener();
}

function checkMapsReady() {
  if (window.google?.maps?.Map) setMapsStatus("ready");
}

function handleMapsError() {
  setMapsStatus("error");
}

if (typeof window !== "undefined") {
  window.initMap = checkMapsReady;
  window.gm_authFailure = handleMapsError;
  checkMapsReady();
}

export const GoogleMapsApiProvider = ({
  children,
  onError,
}: {
  children: React.ReactNode;
  onError?: () => void;
}) => {
  const status = React.useSyncExternalStore(subscribe, () => mapsStatus, () => "loading");

  React.useEffect(() => {
    if (!onError || status === "ready") return;
    if (status === "error") {
      onError();
      return;
    }
    const timer = window.setTimeout(onError, 12000);
    return () => window.clearTimeout(timer);
  }, [status, onError]);

  return (
    <>
      <Script
        src={`https://maps.googleapis.com/maps/api/js?key=${env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}&callback=initMap&libraries=places`}
        strategy="afterInteractive"
        onReady={checkMapsReady}
        onError={handleMapsError}
      />
      <GoogleMapsApiContext.Provider value={{ isGoogleMapsApiReady: status === "ready" }}>
        {children}
      </GoogleMapsApiContext.Provider>
    </>
  );
};

export const useGoogleMapsApi = () => {
  const context = React.useContext(GoogleMapsApiContext);
  if (!context) {
    throw new Error(
      "useGoogleMapsApi must be used within a GoogleMapsApiProvider"
    );
  }
  return context;
};
