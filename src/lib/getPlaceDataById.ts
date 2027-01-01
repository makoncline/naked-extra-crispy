import { getGeocode, getLatLng } from "use-places-autocomplete";

export type GoogleMapsPlaceData = {
  placeId: string;
  state: string;
  city: string;
  lat: number;
  lng: number;
  address: string;
};

export const getPlaceGeoDataById = async (
  placeId: string
): Promise<GoogleMapsPlaceData> => {
  const geocode = await getGeocode({ placeId });
  const result = geocode[0];
  if (!result) throw new Error(`No result found for placeId: ${placeId}`);
  const { address_components: addressComponents, formatted_address } = result;
  const state = addressComponents.find((component) =>
    component.types.includes("administrative_area_level_1")
  )?.short_name;
  const city = addressComponents.find(
    (component) =>
      component.types.includes("sublocality") ||
      component.types.includes("locality")
  )?.long_name;
  if (!state || !/^[A-Z]{2}$/.test(state)) {
    throw new Error(`Invalid state for placeId: ${placeId}`);
  }
  if (!city?.trim() || !formatted_address?.trim()) {
    throw new Error(`Incomplete address for placeId: ${placeId}`);
  }
  const { lat, lng } = getLatLng(result);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Invalid coordinates for placeId: ${placeId}`);
  }
  return {
    placeId,
    state,
    city,
    lat,
    lng,
    address: formatted_address,
  };
};
