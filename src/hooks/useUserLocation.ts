import React from "react";

export const useUserLocation = ({
  onUserLocationEnabled,
}: {
  onUserLocationEnabled: () => void;
}) => {
  const [userLocation, setUserLocation] = React.useState<GeolocationPosition | null>(null);
  const [userLocationError, setUserLocationError] = React.useState(false);
  const [locating, setLocating] = React.useState(false);

  const getUserLocation = React.useCallback(() => {
    if (!navigator.geolocation) {
      setUserLocationError(true);
      return;
    }
    setUserLocationError(false);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setUserLocation(position);
        onUserLocationEnabled();
      },
      () => {
        setLocating(false);
        setUserLocationError(true);
      },
      { maximumAge: 60000, timeout: 10000, enableHighAccuracy: true }
    );
  }, [onUserLocationEnabled]);

  React.useEffect(() => {
    let active = true;
    void navigator.permissions?.query({ name: "geolocation" })
      .then(({ state }) => {
        if (active && state === "granted") getUserLocation();
      })
      .catch(() => {
        // Some browsers allow geolocation only after a tap.
      });
    return () => { active = false; };
  }, [getUserLocation]);

  return { userLocation, userLocationError, getUserLocation, locating };
};
