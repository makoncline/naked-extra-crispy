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

export const GoogleMapsApiProvider = ({
  children,
  onError,
}: {
  children: React.ReactNode;
  onError?: () => void;
}) => {
  const [isReady, setIsReady] = React.useState(false);

  React.useEffect(() => {
    window.initMap = () => setIsReady(true);
    window.gm_authFailure = onError;
    if (window.google?.maps?.Map) window.initMap();
    return () => {
      delete window.initMap;
      delete window.gm_authFailure;
    };
  }, [onError]);

  React.useEffect(() => {
    if (isReady || !onError) return;
    const timer = window.setTimeout(onError, 12000);
    return () => window.clearTimeout(timer);
  }, [isReady, onError]);

  return (
    <>
      <Script
        src={`https://maps.googleapis.com/maps/api/js?key=${env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}&callback=initMap&libraries=places`}
        strategy="afterInteractive"
        onReady={() => { if (window.google?.maps?.Map) setIsReady(true); }}
        onError={onError}
      />
      <GoogleMapsApiContext.Provider value={{ isGoogleMapsApiReady: isReady }}>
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
