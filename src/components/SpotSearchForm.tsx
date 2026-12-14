import { ArrowDownUp, LocateFixed, RotateCcw } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { stateLabelByValue, type useSpotSearch } from "../hooks/useSpotSearch";
import { SpotAutocomplete } from "./SpotAutocomplete";

const EMPTY_STATE_VALUE = "__empty_state__";
const EMPTY_CITY_VALUE = "__empty_city__";

// Radix can emit "" while the native select is still loading the saved option.
const onLocationChange = (emptyValue: string, select: (value: string) => void) =>
  (value: string) => {
    if (value) select(value === emptyValue ? "" : value);
  };

export const SpotSearchForm = ({
  search,
  onPick,
}: {
  search: ReturnType<typeof useSpotSearch>;
  onPick?: (name: string) => void;
}) => {
  const { filters, reverse, userLocation, userLocationError } = search;

  return (
    <form
      className="filters"
      autoComplete="off"
      data-lpignore="true"
      onSubmit={(event) => event.preventDefault()}
    >
      <SpotAutocomplete
        spots={search.filteredSpots}
        value={filters.name}
        setValue={search.handleChangeName}
        onPick={onPick}
      />
      {userLocation ? (
        <Select value={filters.distance} onValueChange={search.handleSelectDistance}>
          <SelectTrigger id="distance" aria-label="Within distance">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any distance</SelectItem>
            {[3, 5, 10, 25, 50, 100].map((miles) => (
              <SelectItem key={miles} value={String(miles)}>{miles} miles</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : !onPick && (
        <button type="button" className="nearby" disabled={search.locating} onClick={search.getUserLocation}>
          <LocateFixed size={18} /> Near me
        </button>
      )}
      <Select
        value={filters.state || EMPTY_STATE_VALUE}
        onValueChange={onLocationChange(EMPTY_STATE_VALUE, search.handleSelectState)}
      >
        <SelectTrigger id="state" aria-label="State">
          <SelectValue placeholder="Pick a state" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={EMPTY_STATE_VALUE}>Pick a state</SelectItem>
          {search.stateOptions.map((state) => (
            <SelectItem key={state} value={state}>
              {stateLabelByValue.get(state) ?? state}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filters.city || EMPTY_CITY_VALUE}
        onValueChange={onLocationChange(EMPTY_CITY_VALUE, search.handleSelectCity)}
      >
        <SelectTrigger id="city" aria-label="City">
          <SelectValue placeholder="Select a city" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={EMPTY_CITY_VALUE}>Select a city</SelectItem>
          {search.cityOptions.map((city) => (
            <SelectItem key={city} value={city}>{city}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={search.sortBy} onValueChange={search.handleSelectSortOrder}>
        <SelectTrigger id="sort" aria-label="Sort by">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {userLocation && (
            <SelectItem value="distance">{reverse ? "Closest" : "Farthest"}</SelectItem>
          )}
          <SelectItem value="rating">{reverse ? "Top rated" : "Lowest rated"}</SelectItem>
          <SelectItem value="numWings">{reverse ? "Most ratings" : "Fewest ratings"}</SelectItem>
          <SelectItem value="name">{reverse ? "Name A–Z" : "Name Z–A"}</SelectItem>
        </SelectContent>
      </Select>
      <div className="flex gap-2">
        <button
          type="button"
          aria-label="Reverse sort order"
          title="Reverse sort order"
          onClick={() => search.setReverse(!reverse)}
        >
          <ArrowDownUp size={18} />
        </button>
        <button type="button" aria-label="Reset search" title="Reset search" onClick={search.handleReset}>
          <RotateCcw size={18} />
        </button>
      </div>
      {userLocationError && (
        <p className="col-span-full text-sm text-destructive" role="alert">
          Could not find your location. Check your browser permissions or pick a city.
        </p>
      )}
    </form>
  );
};
