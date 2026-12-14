// The external Maps script supplies the camera and overlay panes. The app owns all pins.
class FakeMap {
  constructor(element) {
    this.element = element;
    this.zoom = 8;
  }
  addListener(event, listener) {
    if (event === "idle") this.idle = listener;
    return { remove() {} };
  }
  getBounds() {
    const center = this.center;
    return { contains: (point) => !center || Math.abs(center.lng - point.lng) < 0.05 };
  }
  getZoom() { return this.zoom; }
  getDiv() { return this.element; }
  setZoom(zoom) { this.moveCamera({ center: this.center, zoom }); }
  moveCamera({ center, zoom }) {
    this.center = center;
    this.zoom = zoom;
    this.idle();
  }
  fitBounds() {
    this.moveCamera({ center: null, zoom: 8 });
  }
}

class OverlayView {
  static preventMapHitsAndGesturesFrom() {}
  setMap(map) {
    this.map = map;
    if (!map) return this.onRemove();
    this.onAdd();
    this.draw();
  }
  getPanes() { return { overlayMouseTarget: this.map.element }; }
  getProjection() {
    const pixel = ({ lng }) => ({
      x: lng > -78 ? 275 : 165 + (lng + 78.87) * 256 * 2 ** this.map.zoom / 360,
      y: 150,
    });
    return {
      fromLatLngToDivPixel: pixel,
      fromLatLngToContainerPixel: pixel,
    };
  }
}

window.google = { maps: {
  Map: FakeMap,
  LatLng: class { constructor(lat, lng) { this.lat = lat; this.lng = lng; } },
  LatLngBounds: class { extend() {} isEmpty() { return false; } },
  OverlayView,
  event: { clearInstanceListeners() {} },
} };
window.initMap();
