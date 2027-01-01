import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { getBoundsOfDistance } from "geolib";
import Supercluster from "supercluster";
import { useGoogleMapsApi } from "./GoogleMapsApiProvider";
import type { useSpotSearch } from "../hooks/useSpotSearch";
import { Spinner } from "./Spiner";
import styles from "./SpotMap.module.css";

type Search = ReturnType<typeof useSpotSearch>;
type Spot = Search["filteredSpots"][number];
type Point = google.maps.LatLngLiteral;
export type MapViewport = { map: google.maps.Map; zoom: number; bounds: google.maps.LatLngBounds };
export const maxZoom = 19;
export const detailZoom = 12;
const center = { lat: 39.81, lng: -98.56 };

const streetStyles: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#eee8da" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#554c41" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#fffcf1" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#cfdbbb" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#fffdf5" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#cabc9f" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#aed8df" }] },
];

function fitSearch(map: google.maps.Map, search: Search) {
  const { filteredSpots, userLocation, filters } = search;
  const points = filteredSpots.flatMap(({ place }) => place ? [place] : []);
  const bounds = new google.maps.LatLngBounds();
  if (userLocation && filters.distance !== "any" && !filters.name) {
    const { latitude, longitude } = userLocation.coords;
    bounds.extend({ lat: latitude, lng: longitude });
    if (!points.length) {
      const corners = getBoundsOfDistance({ latitude, longitude }, Number(filters.distance) * 1609.344);
      for (const corner of corners) {
        bounds.extend({ lat: corner.latitude, lng: corner.longitude });
      }
    }
  } else if (points.length === 1 && points[0]) {
    map.moveCamera({ center: points[0], zoom: 15 });
    return;
  }
  for (const point of points) bounds.extend(point);
  if (!bounds.isEmpty()) map.fitBounds(bounds, { top: 50, right: 28, bottom: 38, left: 28 });
}

type Pixel = { x: number; y: number };
type ScorePin = { point: Pixel; label: Pixel; element: HTMLElement };
const scoreOffset = 21;

function placeScore(point: Pixel, locations: Pixel[], placed: ScorePin[], width: number, height: number) {
  const fits = ({ x, y }: Pixel) => x >= 27 && x <= width - 27 && y >= 23 && y <= height - 42
    && locations.every((spot) => Math.abs(x - spot.x) >= 25 || Math.abs(y - spot.y) >= scoreOffset)
    && placed.every(({ label }) => Math.abs(x - label.x) >= 52 || Math.abs(y - label.y) >= 46);
  const above = { x: point.x, y: point.y - scoreOffset };
  if (fits(above)) return above;

  // Look for the closest free tap target, starting just outside the location dot.
  for (let radius = 26; radius < Math.max(width, height); radius += 8) {
    const steps = 4 * Math.ceil(radius / 8);
    for (let i = 0; i < steps; i++) {
      const angle = 2 * Math.PI * i / steps;
      const candidate = {
        x: point.x + Math.round(radius * Math.sin(angle)),
        y: point.y - Math.round(radius * Math.cos(angle)),
      };
      if (fits(candidate)) return candidate;
    }
  }
  return above;
}

function shortenLines(pins: ScorePin[]) {
  const distanceSquared = (point: Pixel, label: Pixel) => (point.x - label.x) ** 2 + (point.y - label.y) ** 2;
  for (const [i, a] of pins.entries()) {
    for (const b of pins.slice(i + 1)) {
      const current = distanceSquared(a.point, a.label) + distanceSquared(b.point, b.label);
      const swapped = distanceSquared(a.point, b.label) + distanceSquared(b.point, a.label);
      if (swapped < current) [a.label, b.label] = [b.label, a.label];
    }
  }
}

function drawPins(layer: HTMLDivElement, projection: google.maps.MapCanvasProjection, map: google.maps.Map) {
  // Google can remove the map container before it reports an authentication error.
  const container = map.getDiv();
  if (!container) return;
  const { clientWidth, clientHeight } = container;
  const points = Array.from(layer.children).flatMap((element) => {
    if (!(element instanceof HTMLElement)) return [];
    const latLng = new google.maps.LatLng(Number(element.dataset.lat), Number(element.dataset.lng));
    const anchor = projection.fromLatLngToDivPixel(latLng);
    if (!anchor) return [];
    element.style.left = anchor.x + "px";
    element.style.top = anchor.y + "px";
    const id = element.dataset.spot;
    if (!id) {
      element.removeAttribute("data-shifted");
      return [];
    }
    const point = projection.fromLatLngToContainerPixel(latLng);
    if (!point || point.x < 0 || point.x > clientWidth || point.y < 0 || point.y > clientHeight) return [];
    const distance = Math.abs(point.x - clientWidth / 2) + Math.abs(point.y - scoreOffset - clientHeight / 2);
    return [{ element, point, distance, id }];
  });

  // Give labels near the edges first choice as they have less room to move.
  points.sort((a, b) => b.distance - a.distance || a.id.localeCompare(b.id));
  const locations = points.map(({ point }) => point);
  const pins: ScorePin[] = [];
  for (const { element, point } of points) {
    const label = placeScore(point, locations, pins, clientWidth, clientHeight);
    pins.push({ element, point, label });
  }
  shortenLines(pins);
  for (const { element, point, label } of pins) {
    const dx = label.x - point.x;
    const dy = label.y - point.y;
    element.toggleAttribute("data-shifted", dx !== 0 || dy !== -scoreOffset);
    element.style.setProperty("--dx", dx + "px");
    element.style.setProperty("--dy", dy + "px");
    element.style.setProperty("--length", Math.hypot(dx, dy) + "px");
    element.style.setProperty("--angle", Math.atan2(dy, dx) + "rad");
  }
}

function PinLayer({ map, children }: { map: google.maps.Map; children: ReactNode }) {
  const [layer] = useState(() => document.createElement("div"));
  const overlayRef = useRef<google.maps.OverlayView | null>(null);

  useEffect(() => {
    const overlay = new google.maps.OverlayView();
    overlay.onAdd = () => {
      overlay.getPanes()?.overlayMouseTarget.appendChild(layer);
      google.maps.OverlayView.preventMapHitsAndGesturesFrom(layer);
    };
    overlay.draw = () => {
      overlayRef.current = overlay;
      drawPins(layer, overlay.getProjection(), map);
    };
    overlay.onRemove = () => {
      overlayRef.current = null;
      layer.remove();
    };
    overlay.setMap(map);
    return () => overlay.setMap(null);
  }, [layer, map]);

  useLayoutEffect(() => {
    overlayRef.current?.draw();
  });

  return createPortal(children, layer);
}

function Pin({ lat, lng, spotId, children }: Point & { spotId?: string; children: ReactNode }) {
  return (
    <div className={styles.pin} data-lat={lat} data-lng={lng} data-spot={spotId}>
      {children}
    </div>
  );
}

function SpotPins({ camera, spots, selectedId, onSelect }: {
  camera: MapViewport;
  spots: Spot[];
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const { map, zoom } = camera;
  const index = new Supercluster<{ spot: Spot }>({
    extent: 256, radius: 56, maxZoom: detailZoom - 1,
  });
  index.load(spots.flatMap((spot) => spot.place ? [{
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [spot.place.lng, spot.place.lat] },
    properties: { spot },
  }] : []));

  return index.getClusters([-180, -90, 180, 90], zoom).map(({ geometry, properties }) => {
    const [lng, lat] = geometry.coordinates;
    if (lng === undefined || lat === undefined) return null;

    if ("cluster_id" in properties) {
      const { cluster_id, point_count } = properties;
      const members = index.getLeaves(cluster_id, Infinity).map(({ properties }) => properties.spot);
      const active = members.find((spot) => spot.id === selectedId);
      const expand = () => {
        const target = index.getClusterExpansionZoom(cluster_id);
        const nextZoom = Math.min(detailZoom, Math.max(zoom + 2, target));
        map.moveCamera({ center: { lat, lng }, zoom: nextZoom });
      };
      return (
        <Pin key={`group-${cluster_id}`} lat={lat} lng={lng}>
          <button
            type="button"
            className={active && point_count <= 10 ? styles.score : styles.cluster}
            aria-label={`Explore ${point_count} spots${active ? " including " + active.name : ""}`}
            data-selected={!!active}
            onClick={expand}
          >
            {active && point_count <= 10 ? (
              <>{active.numWings ? active.rating.toFixed(1) : "New"}<small>+{point_count - 1}</small></>
            ) : point_count}
          </button>
        </Pin>
      );
    }

    const { spot } = properties;
    const score = spot.numWings ? spot.rating.toFixed(1) : "New";
    return (
      <Pin key={spot.id} spotId={zoom >= detailZoom ? spot.id : undefined} lat={lat} lng={lng}>
        <button
          type="button"
          className={styles.score}
          data-new={!spot.numWings}
          aria-label={`${spot.name}, ${spot.numWings ? score + " out of 10" : "unrated"}`}
          aria-pressed={selectedId === spot.id}
          onClick={() => onSelect(spot.id)}
        >
          {score}
        </button>
      </Pin>
    );
  });
}

export default function SpotMap({ search, spots, selectedId, onSelect, camera, onViewport, fitRequest }: {
  search: Search;
  spots: Spot[];
  selectedId?: string;
  onSelect: (id: string) => void;
  camera?: MapViewport;
  onViewport: (viewport: MapViewport | undefined) => void;
  fitRequest: number;
}) {
  const { isGoogleMapsApiReady } = useGoogleMapsApi();
  const ready = useRouter().isReady && isGoogleMapsApiReady;
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const { filters, userLocation, spotCount } = search;

  useEffect(() => {
    if (!host.current || !ready) return;
    const map = new google.maps.Map(host.current, {
      center, zoom: 3, minZoom: 2, maxZoom,
      clickableIcons: false,
      disableDefaultUI: true,
      gestureHandling: "greedy",
      styles: streetStyles,
    });
    mapRef.current = map;
    const idle = map.addListener("idle", () => {
      const bounds = map.getBounds();
      const zoom = map.getZoom();
      if (!bounds || zoom == null) return;
      onViewport({ map, zoom, bounds });
    });
    return () => {
      idle.remove();
      google.maps.event.clearInstanceListeners(map);
      mapRef.current = null;
      onViewport(undefined);
    };
  }, [ready, onViewport]);

  // A score or sort change must keep the neighborhood the visitor panned to.
  const frameSearch = useEffectEvent(() => {
    if (mapRef.current) fitSearch(mapRef.current, search);
  });
  useEffect(() => {
    frameSearch();
  }, [ready, filters.name, filters.state, filters.city, filters.distance,
    userLocation, spotCount, fitRequest]);

  return (
    <>
      <div ref={host} className={styles.canvas} />
      {!camera && <div className={styles.loading} role="status"><Spinner /> Loading map</div>}
      {ready && camera && (
        <PinLayer map={camera.map}>
          <SpotPins camera={camera} spots={spots} selectedId={selectedId} onSelect={onSelect} />
          {userLocation && (
            <Pin lat={userLocation.coords.latitude} lng={userLocation.coords.longitude}>
              <div className={styles.position} role="img" aria-label="Your location" />
            </Pin>
          )}
        </PinLayer>
      )}
    </>
  );
}
