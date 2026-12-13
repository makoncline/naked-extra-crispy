import { getDistance } from "geolib";
import { useRouter } from "next/router";
import React from "react";
import { STATE_OPTIONS } from "../components/SelectStateOptions";
import { scrollToId } from "../components/ScrollToElement";
import { convertMetersToMiles, formatDistance } from "../lib/distance";
import {
  type DistanceFilterValues,
  type FilterValues,
  type SortOrder,
  buildSearchStateQuery,
  buildSearchStateQueryValues,
  defaultFilterValues,
  isSearchStateQueryChanged,
  normalizeLocationFilters,
  parseFiltersFromQueryWithDefaults,
  parseReverseFromQuery,
  parseSortByFromQuery,
} from "../lib/searchStateQuery";
import { type RouterOutputs } from "../utils/trpc";
import { useUserLocation } from "./useUserLocation";

export const stateLabelByValue: Map<string, string> = new Map(
  STATE_OPTIONS.map(({ value, label }) => [value, label] as const)
);

export const useSpotSearch = ({
  spots = [],
}: {
  spots?: RouterOutputs["public"]["getAllSpots"];
}) => {
  const router = useRouter();
  const [selectedSpotId, setSelectedSpotId] = React.useState<string | null>(
    null
  );

  const [edits, setEdits] = React.useState<Partial<FilterValues>>({});
  const [order, setSortBy] = React.useState<SortOrder>();
  const [reversed, setReverse] = React.useState<boolean>();
  const preferNearby = React.useRef(false);
  const handleUserLocationEnabled = React.useCallback(() => {
    if (preferNearby.current) {
      setSortBy("distance");
      setEdits((prev) => ({ ...prev, state: "", city: "", distance: "10" }));
      preferNearby.current = false;
    }
  }, [setEdits, setSortBy]);

  const { userLocation, userLocationError, getUserLocation: locate } = useUserLocation({
    onUserLocationEnabled: handleUserLocationEnabled,
  });
  const getUserLocation = () => {
    preferNearby.current = true;
    locate();
  };
  const defaultSortBy: SortOrder = userLocation ? "distance" : "rating";
  const defaultFilters = React.useMemo<FilterValues>(
    () => ({
      ...defaultFilterValues,
      distance: userLocation ? "10" : "any",
    }),
    [userLocation]
  );

  const filters = React.useMemo(
    () => normalizeLocationFilters({
      ...parseFiltersFromQueryWithDefaults(router.query.filters, defaultFilters),
      ...edits,
    }),
    [router.query.filters, defaultFilters, edits]
  );
  const reverse = reversed ?? parseReverseFromQuery(router.query.reverse);
  const sortBy = order ?? parseSortByFromQuery(router.query.sortBy, defaultSortBy);

  React.useEffect(() => {
    if (!router.isReady) return;
    const nextQueryValues = buildSearchStateQueryValues({
      filters,
      reverse,
      sortBy,
      defaultSortBy,
      defaultFilters,
    });

    if (isSearchStateQueryChanged(router.query, nextQueryValues)) {
      void router.replace(
        {
          query: buildSearchStateQuery(router.query, nextQueryValues),
        },
        undefined,
        { scroll: false, shallow: true }
      );
    }
  }, [defaultFilters, defaultSortBy, filters, reverse, sortBy, router]);

  const spotDistancesMap =
    userLocation &&
    spots.reduce((map, spot) => {
      if (!spot.place) {
        return map;
      }
      const { lat: spotLat, lng: spotLng } = spot.place;
      const { latitude: userLat, longitude: userLng } = userLocation.coords;
      const distance = getDistance(
        { latitude: userLat, longitude: userLng },
        { latitude: spotLat, longitude: spotLng }
      );
      return Object.assign(map, {
        [spot.id]: { distance, display: formatDistance(distance) },
      });
    }, {} as Record<string, { distance: number; display: string }>);

  const nameFilteredSpots = spots.filter((spot) =>
    filters.name
      ? spot.name.toLowerCase().includes(filters.name.toLowerCase())
      : true
  );

  const filteredSpots = nameFilteredSpots
    .filter((spot) => (filters.state ? spot.state === filters.state : true))
    .filter((spot) => (filters.city ? spot.city === filters.city : true))
    .filter((spot) => {
      if (!userLocation) {
        return true;
      }
      const spotDistanceMeters = spotDistancesMap?.[spot.id]?.distance;
      if (filters.distance === "any") {
        return true;
      }
      if (spotDistanceMeters == null) {
        return false;
      }
      const distanceFilterNumber = parseInt(filters.distance, 10);
      const spotDistanceMiles = convertMetersToMiles(spotDistanceMeters);
      return spotDistanceMiles <= distanceFilterNumber;
    })
    .sort((spotA, spotB) => {
      let result = 0;
      if (sortBy === "rating") {
        result = spotA.rating > spotB.rating ? -1 : 1;
      } else if (sortBy === "name") {
        result = spotA.name > spotB.name ? 1 : -1;
      } else if (sortBy === "numWings") {
        result = spotA.numWings > spotB.numWings ? -1 : 1;
      } else if (sortBy === "distance") {
        const spotADistance = spotDistancesMap?.[spotA.id]?.distance;
        const spotBDistance = spotDistancesMap?.[spotB.id]?.distance;
        if (userLocation && spotADistance != null && spotBDistance != null) {
          result = spotADistance - spotBDistance;
        } else if (spotADistance != null) {
          return -1;
        } else if (spotBDistance != null) {
          return 1;
        }
      }
      return reverse ? result : result * -1;
    });

  const stateCounts = new Map<string, number>();
  for (const spot of nameFilteredSpots) {
    const state = spot.state.trim();
    if (state) stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
  }
  const stateOptions = Array.from(stateCounts.keys()).sort();
  const cityOptions = Array.from(
    new Set(nameFilteredSpots.map((spot) => spot.city.trim()).filter(Boolean))
  ).sort();

  const handleChangeName = (value: string) => {
    setEdits((prev) => ({ ...prev, name: value }));
    setSelectedSpotId(null);
  };
  const handleSelectState = (state: string) => {
    preferNearby.current = false;
    const nextState = state === "__empty_state__" ? "" : state;
    setEdits({
      ...filters,
      state: nextState,
      city: nextState ? "" : filters.city,
      distance: nextState ? "any" : filters.distance,
    });
    setSelectedSpotId(null);
  };
  const handleSelectCity = (city: string) => {
    preferNearby.current = false;
    const nextCity = city === "__empty_city__" ? "" : city;
    setEdits({
      ...filters,
      city: nextCity,
      state: nextCity ? "" : filters.state,
      distance: nextCity ? "any" : filters.distance,
    });
    setSelectedSpotId(null);
  };
  const handleSelectDistance = (distance: string) => {
    const nextDistance = distance as DistanceFilterValues;
    setEdits({
      ...filters,
      distance: nextDistance,
      state: nextDistance !== "any" ? "" : filters.state,
      city: nextDistance !== "any" ? "" : filters.city,
    });
    setSelectedSpotId(null);
  };
  const handleSelectSortOrder = (nextSortBy: string) => {
    preferNearby.current = false;
    setSortBy(nextSortBy as SortOrder);
    setSelectedSpotId(null);
  };
  const handleSelectSpot = (spotId: string) => {
    scrollToId("map");
    setSelectedSpotId(spotId);
  };
  const handleReset = () => {
    preferNearby.current = false;
    setEdits(defaultFilters);
    setSortBy(defaultSortBy);
    setReverse(true);
    setSelectedSpotId(null);
  };

  return {
    cityOptions,
    filteredSpots,
    filters,
    getUserLocation,
    handleChangeName,
    handleReset,
    handleSelectCity,
    handleSelectDistance,
    handleSelectSortOrder,
    handleSelectSpot,
    handleSelectState,
    numFilteredSpots: filteredSpots.length,
    reverse,
    selectedSpot: spots.find((spot) => spot.id === selectedSpotId),
    selectedSpotId,
    setReverse,
    sortBy,
    spotDistancesMap,
    stateCounts,
    stateOptions,
    userLocation,
    userLocationError,
  };
};
