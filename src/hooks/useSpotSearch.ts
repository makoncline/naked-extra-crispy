import { cityGuideFor, cityGuides, compareByRating, type CityGuideId } from "@/lib/cityGuides";
import getDistance from "geolib/es/getDistance";
import { useRouter } from "next/router";
import React from "react";
import { STATE_OPTIONS } from "../components/SelectStateOptions";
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

const guideByArea = new Map<string, CityGuideId>(
  (Object.keys(cityGuides) as CityGuideId[]).map((id) => [cityGuides[id].area, id] as const)
);

export const useSpotSearch = ({
  spots = [],
  nearbyDistance = "10",
}: {
  spots?: RouterOutputs["public"]["getAllSpots"];
  nearbyDistance?: DistanceFilterValues;
}) => {
  const router = useRouter();
  const [edits, setEdits] = React.useState<Partial<FilterValues>>({});
  const [order, setSortBy] = React.useState<SortOrder>();
  const [reversed, setReverse] = React.useState<boolean>();
  const preferNearby = React.useRef(false);
  const handleUserLocationEnabled = React.useCallback(() => {
    if (preferNearby.current) {
      setSortBy("distance");
      setReverse(true);
      setEdits((prev) => ({ ...prev, state: "", city: "", distance: nearbyDistance }));
      preferNearby.current = false;
    }
  }, [nearbyDistance, setSortBy, setReverse, setEdits]);

  const { userLocation, userLocationError, locating, getUserLocation: locate } = useUserLocation({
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
      distance: userLocation ? nearbyDistance : "any",
    }),
    [userLocation, nearbyDistance]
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
      defaultFilters: filters.city ? defaultFilterValues : defaultFilters,
    });

    if (filters.city && router.query.sortBy === "rating" && sortBy === "rating") {
      nextQueryValues.sortBy = "rating";
    }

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

  const matchingSpots = spots
    .filter((spot) => spot.name.toLowerCase().includes(filters.name.toLowerCase()))
    .filter((spot) => !filters.highScore || spot.rating >= 8)
    .filter((spot) => !filters.multipleRatings || spot.numWings >= 2);

  const selectedGuide = guideByArea.get(filters.city);
  const filteredSpots = matchingSpots
    .filter((spot) => (filters.state ? spot.state === filters.state : true))
    .filter((spot) => selectedGuide
      ? cityGuideFor(spot) === selectedGuide
      : !filters.city || spot.city === filters.city)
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
        result = compareByRating(spotA, spotB);
      } else if (sortBy === "name") {
        result = spotA.name.localeCompare(spotB.name);
      } else if (sortBy === "numWings") {
        result = spotB.numWings - spotA.numWings;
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
  const cities = new Set<string>();
  for (const spot of matchingSpots) {
    const state = spot.state.trim();
    if (state) stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
    const city = spot.city.trim();
    if (city && !guideByArea.has(city)) cities.add(city);
    const guide = cityGuideFor(spot);
    if (guide) cities.add(cityGuides[guide].area);
  }
  const stateOptions = Array.from(stateCounts.keys()).sort();
  const cityOptions = Array.from(cities).sort();

  const handleChangeName = (value: string) => {
    setEdits((prev) => ({ ...prev, name: value }));
  };
  const handleSelectState = (nextState: string) => {
    preferNearby.current = false;
    setEdits({
      ...filters,
      state: nextState,
      city: nextState ? "" : filters.city,
      distance: nextState ? "any" : filters.distance,
    });
  };
  const handleSelectCity = (nextCity: string) => {
    preferNearby.current = false;
    setEdits({
      ...filters,
      city: nextCity,
      state: nextCity ? "" : filters.state,
      distance: nextCity ? "any" : filters.distance,
    });
  };
  const handleSelectDistance = (distance: string) => {
    if (!distance) return;
    const nextDistance = distance as DistanceFilterValues;
    setEdits({
      ...filters,
      distance: nextDistance,
      state: nextDistance !== "any" ? "" : filters.state,
      city: nextDistance !== "any" ? "" : filters.city,
    });
  };
  const handleSelectSortOrder = (nextSortBy: string) => {
    if (!nextSortBy) return;
    preferNearby.current = false;
    setSortBy(nextSortBy as SortOrder);
  };
  const toggleRatingFilter = (key: "highScore" | "multipleRatings") => {
    setEdits((prev) => ({ ...prev, [key]: !filters[key] }));
  };
  const handleReset = () => {
    preferNearby.current = false;
    setEdits(defaultFilters);
    setSortBy(defaultSortBy);
    setReverse(true);
  };

  return {
    cityOptions,
    filteredSpots,
    locating,
    filters,
    getUserLocation,
    handleChangeName,
    handleReset,
    handleSelectCity,
    handleSelectDistance,
    handleSelectSortOrder,
    toggleRatingFilter,
    handleSelectState,
    numFilteredSpots: filteredSpots.length,
    reverse,
    setReverse,
    sortBy,
    spotCount: spots.length,
    spotDistancesMap,
    stateCounts,
    stateOptions,
    userLocation,
    userLocationError,
  };
};
