const places = ["Alpha", "Beta", "Slow", "Rejected", "Incomplete"].map(name => ({
  place_id: crypto.randomUUID(),
  description: `${name} Wings, Denver, CO`,
  structured_formatting: { main_text: `${name} Wings`, secondary_text: "Denver, CO" },
}));

class AutocompleteService {
  getPlacePredictions(request, callback) {
    window.lastPredictionRequest = request;
    const matches = places.filter(place => place.description.startsWith(request.input));
    callback(matches, matches.length ? "OK" : "ZERO_RESULTS");
  }
}

const attempted = new Set();

class Geocoder {
  geocode({ placeId }, callback) {
    const place = places.find(place => place.place_id === placeId);
    if (!place) return callback([], "ZERO_RESULTS");
    const name = place.description.split(" ")[0];
    const first = !attempted.has(placeId);
    attempted.add(placeId);
    if (first && name === "Rejected") return callback(null, "REQUEST_DENIED");

    const components = [{ types: ["locality"], long_name: "Denver" }];
    if (!first || name !== "Incomplete") {
      components.push({ types: ["administrative_area_level_1"], short_name: "CO" });
    }
    const reply = () => callback([{
      place_id: placeId,
      formatted_address: `123 ${name} St, Denver, CO`,
      address_components: components,
      geometry: { location: { lat: () => 39.7392, lng: () => -104.9903 } },
    }], "OK");
    if (name !== "Slow") return reply();
    window.releaseSlow = () => {
      reply();
      // Let the browser paint the result before checking that the form did not change.
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    };
  }
}

window.google = { maps: { Map: class {}, places: { AutocompleteService }, Geocoder } };
window.initMap();
