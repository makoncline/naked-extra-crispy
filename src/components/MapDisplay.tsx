import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { List, LocateFixed, Map, MessageSquare, Minus, Plus, Scan, Search, Star, X } from "lucide-react";
import { env } from "../env/client.mjs";
import { stateLabelByValue, type useSpotSearch } from "../hooks/useSpotSearch";
import { GoogleMapsApiProvider } from "./GoogleMapsApiProvider";
import { MapSpotCard, MapSpotList } from "./MapResults";
import { SpotSearchForm } from "./SpotSearchForm";
import SpotMap, { type MapViewport, detailZoom, maxZoom } from "./SpotMap";
import styles from "./MapDisplay.module.css";

const StateMap = dynamic(() => import("./StateMap"));

type SearchState = ReturnType<typeof useSpotSearch>;

export const MapDisplay = ({ search, onHide }: {
  search: SearchState;
  onHide?: () => void;
}) => {
  const { filteredSpots, filters, spotDistancesMap, userLocation } = search;
  const [camera, setCamera] = useState<MapViewport>();
  const [selectedId, setSelectedId] = useState<string>();
  const [panel, setPanel] = useState<"map" | "list" | "states">("map");
  const [searchOpen, setSearchOpen] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const [unavailable, setUnavailable] = useState(!env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  const handleMapError = useCallback(() => setUnavailable(true), []);
  const nearby = !!userLocation && filters.distance !== "any";
  const area = filters.city || stateLabelByValue.get(filters.state) || filters.state;
  const mobileOnly = filteredSpots.length > 0 && filteredSpots.every((spot) => spot.venue?.mobile);
  const inView = unavailable || mobileOnly
    ? filteredSpots
    : filteredSpots.filter(({ place }) => place && (!camera || camera.bounds.contains(place)));
  const selected = inView.find((spot) => spot.id === selectedId) ?? inView[0];
  const statesOpen = panel === "states" && !unavailable;
  const showList = !mobileOnly && (unavailable || panel === "list");
  const Heading = onHide ? "h2" : "h1";

  const select = (id: string) => {
    setSelectedId(id);
    setPanel("map");
  };
  const reset = () => {
    search.handleReset();
    setSelectedId(undefined);
    setFitRequest((n) => n + 1);
  };
  const step = (direction: number) => {
    const index = inView.findIndex((spot) => spot === selected);
    const next = inView[(index + direction + inView.length) % inView.length];
    if (next) setSelectedId(next.id);
  };
  const togglePanel = (next: "list" | "states") => {
    setPanel(panel === next ? "map" : next);
    setSearchOpen(false);
  };
  const noMatches = !filteredSpots.length;
  const hasPins = filteredSpots.some(({ place }) => place);
  const count = unavailable ? "spots" : "in view";
  const directory = { pathname: "/spots", query: { filters: JSON.stringify(filters) } };
  const directoryClass = mobileOnly ? "underline" : undefined;
  const directoryAction = onHide
    ? <button type="button" className={directoryClass} onClick={onHide}>View in directory</button>
    : <Link className={directoryClass} href={directory}>View in directory</Link>;

  return (
    <section id="search" className={styles.explorer} aria-label="Wing map">
      <div className={styles.top}>
        <Heading className="headline">Wing map</Heading>
        <span className="count">{inView.length}<span className="sr-only"> spots</span></span>
        <button
          type="button"
          aria-label="Search and filters"
          aria-expanded={searchOpen}
          aria-controls="map-filters"
          onClick={() => {
            setSearchOpen(!searchOpen);
            if (statesOpen) setPanel("map");
          }}
        >
          {searchOpen ? <X /> : <Search />}
        </button>
        {!unavailable && !mobileOnly && (
          <button
            type="button"
            className={styles.mode}
            onClick={() => togglePanel("list")}
          >
            {showList ? <><Map /> Map</> : <><List /> List</>}
          </button>
        )}
        {onHide && <button type="button" aria-label="Hide map" onClick={onHide}><X /></button>}
      </div>

      <div className={styles.quick}>
        <button type="button" aria-pressed={filters.highScore}
          onClick={() => search.toggleRatingFilter("highScore")}>
          <Star /> 8+ score
        </button>
        <button type="button" aria-pressed={filters.multipleRatings}
          onClick={() => search.toggleRatingFilter("multipleRatings")}>
          <MessageSquare /> 2+ ratings
        </button>
        <button type="button" aria-pressed={nearby} disabled={search.locating}
          onClick={() => {
            setSelectedId(undefined);
            if (statesOpen) setPanel("map");
            if (nearby) search.handleSelectDistance("any");
            else search.getUserLocation();
          }}>
          <LocateFixed /> {search.locating ? "Locating…" : nearby ? `Within ${filters.distance} mi` : "Near me"}
        </button>
      </div>

      <div id="map-filters" hidden={!searchOpen}>
        <SpotSearchForm search={search} onPick={(name) => {
          search.handleChangeName(name);
          setSearchOpen(false);
        }} />
      </div>
      {!searchOpen && (filters.name || area) && (
        <div className={styles.applied}>
          {filters.name && <button type="button" onClick={() => search.handleChangeName("")}>
            {filters.name} <X aria-label="Clear name" />
          </button>}
          {area && <button type="button" onClick={() => filters.city ? search.handleSelectCity("") : search.handleSelectState("")}>
            {area} <X aria-label="Clear location" />
          </button>}
        </div>
      )}
      {!searchOpen && !area && !filters.name && search.userLocationError && (
        <p role="alert">Location unavailable. Allow location access or search by city.</p>
      )}

      {unavailable && !mobileOnly && (
        <>
          <p role="status">Street map unavailable. Pick a state or use the list.</p>
          <StateMap search={search} />
        </>
      )}
      <div className={styles.frame} hidden={mobileOnly && !statesOpen}>
        {statesOpen && (
          <div className={styles.states}>
            <StateMap search={search} onPick={() => setPanel("map")} />
          </div>
        )}
        {!unavailable && !mobileOnly && (
          <div className={styles.street} inert={showList || statesOpen}>
            <GoogleMapsApiProvider onError={handleMapError}>
              <SpotMap
                search={search}
                spots={inView}
                selectedId={selected?.id}
                onSelect={select}
                camera={camera}
                onViewport={setCamera}
                fitRequest={fitRequest}
              />
            </GoogleMapsApiProvider>
          </div>
        )}
        {showList && !!inView.length && (
          <MapSpotList spots={inView} selectedId={selected?.id} autoFocus={!unavailable && !searchOpen}
            onSelect={select} distances={spotDistancesMap} />
        )}
        {!statesOpen && !inView.length && (
          <div className={styles.empty}>
            {noMatches ? "No spots match these filters." : !hasPins ? "These spots have no map location." : "No spots in this area."}
            {nearby && filters.distance === "3" && (
              <button type="button" onClick={() => search.handleSelectDistance("10")}>Expand to 10 mi</button>
            )}
            {noMatches && <button type="button" onClick={reset}>Reset filters</button>}
            {nearby && <button type="button" onClick={() => search.handleSelectDistance("any")}>Any distance</button>}
            {!noMatches && hasPins && <button type="button" onClick={() => setFitRequest((n) => n + 1)}>Show all matches</button>}
            {!noMatches && !hasPins && directoryAction}
          </div>
        )}
      </div>

      {mobileOnly ? (
        <p role="status">
          Mobile spots have no fixed location. {directoryAction}
        </p>
      ) : (
        <div className={styles.legend}>
          {!showList && !statesOpen && <><b>8.3</b> Score {camera && camera.zoom < detailZoom && <><b>5</b> Group</>}</>}
          <span role="status">{inView.length} {count}</span>
          {!showList && !statesOpen && camera && (
            <div className={styles.zoom}>
              <button type="button" aria-label="Fit map to results" onClick={() => setFitRequest((n) => n + 1)}>
                <Scan />
              </button>
              <button type="button" aria-label="Zoom out" disabled={camera.zoom <= 2}
                onClick={() => camera.map.setZoom(camera.zoom - 1)}><Minus /></button>
              <button type="button" aria-label="Zoom in" disabled={camera.zoom >= maxZoom}
                onClick={() => camera.map.setZoom(camera.zoom + 1)}><Plus /></button>
            </div>
          )}
        </div>
      )}
      {selected && (
        <MapSpotCard spot={selected} distance={spotDistancesMap?.[selected.id]?.display}
          onStep={inView.length > 1 ? step : undefined} />
      )}
      <div className={styles.links}>
        {!unavailable && <button type="button" aria-expanded={statesOpen} onClick={() => togglePanel("states")}>
          <Map /> {statesOpen ? "Close state map" : "Browse by state"}
        </button>}
        <Link href="/spots/add"><Plus /> Add a spot</Link>
      </div>
    </section>
  );
};
