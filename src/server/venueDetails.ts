type Venue = {
  closed?: true;
  note?: string;
  mobile?: { area: string; schedule: string; guide: "denver" };
};

type Correction = {
  venue?: Venue;
  location?: { city: string; address: string };
};

const closed: Correction = {
  venue: { closed: true, note: "This location has closed." },
};

// Verified 2027-01-01. Google kept these place IDs after the moves.
const stout = {
  oldSpotId: "clcy2781w0001l808532e5h27",
  place: {
    id: "ChIJJ91wx65ZwokRnjW2e69Imic",
    name: "Stout NYC",
    city: "Manhattan",
    state: "NY",
    address: "215 W 35th St, New York, NY 10001, USA",
    lat: 40.752069,
    lng: -73.9907953,
  },
};

const trionas = {
  oldSpotId: "clmzktcmy0000mj088zlw2s5j",
  place: {
    id: "ChIJu1ihgZ9ZwokRPvmn_Z9U84Q",
    name: "Triona's On Third",
    city: "Manhattan",
    state: "NY",
    address: "190 3rd Ave, New York, NY 10003, USA",
    lat: 40.7354827,
    lng: -73.985978,
  },
};

export function relocatedVenue(placeId: string) {
  return [stout, trionas].find(move => move.place.id === placeId && isClosedSpot(move.oldSpotId));
}

// Verified 2027-01-01.
const corrections: Record<string, Correction> = {
  // Park Burger - RiNo. Spitz now occupies 2615 Walnut. https://spitz-restaurant.com/locations
  clmtxv47c0005mh0811uwasff: closed,
  // ShaWING
  clq5bmy6b0004l5087xhwdd3u: {
    venue: {
      mobile: {
        area: "Denver area",
        schedule: "https://www.bestwingsdenver.com/home",
        guide: "denver",
      },
    },
  },
  // Fire on the Mountain https://fotmdenver.com/order/fire-on-the-mountain
  cl8qg0vvd043409ml9z275zfl: {
    location: { city: "Denver", address: "3801 W 32nd Ave, Denver, CO 80211" },
  },
  // Prost https://www.prostbrewing.com/
  cmxq7m8tg000008l6wxvar9v4: {
    location: { city: "Wheat Ridge", address: "3801 Crossing Dr, Wheat Ridge, CO 80401" },
  },
  // Great Divide https://www.flydenver.com/dine/great-divide-brewing/
  clnq34wv80000lb08y718xenr: {
    venue: { note: "DEN airport · Near Gate C32, after security" },
  },
  // Sizzle Machine https://www.littlemachinebeer.com/food-truck
  cmy0d4uk5000007kw6ffbe3ym: {
    venue: { note: "Brewery food truck · Check serving hours" },
  },

  // Mekelburg's (Williamsburg) https://www.bkmag.com/2025/12/28/mekelburgs-williamsburg-closing-next-week/
  cl8qfqrrz009809l8aytvuuex: closed,
  // Scruffy Duffy's Bar (639 Tenth Ave) https://whatnow.com/new-york/restaurants/a-hells-kitchen-gathering-spot-will-shut-down-at-the-end-of-november/
  cled43f0l0001l908jjobi961: closed,
  // Interboro Spirits & Ales https://www.bkmag.com/2023/12/11/interboro-is-closing-its-brooklyn-taproom-after-seven-years-in-business/
  clccn8r1h0001mr089npyhs7o: closed,
  // The Gray Mare https://evgrieve.com/2026/03/the-gray-mare-has-closed-new-concept.html
  cledde1wp0001l508lbuaro1i: closed,
  // Bar Nine https://whatnow.com/new-york/restaurants/cafe-bar-concept-to-join-hells-kitchen/
  clc16xeq5003108l5h8nluqmx: closed,
  // Sauced Up https://evgrieve.com/2023/06/closings-sauced-up-on-2nd-avenue.html
  clh2dvk210000l9080r122lgd: closed,
  // The Grayson https://evgrieve.com/2024/04/a-changing-of-bar-at-16-1st-ave.html
  cl9ubto9i002509jxj3lwcwxh: closed,
  // Offside NYC https://evgrieve.com/2024/12/offside-tavern-has-closed-on-avenue-a.html
  clig54gpo0001la08j2jrar1m: closed,
  // All Stars Sports Bar & Grill https://www.centralparktavern.com/location/central-park-tavern/
  cled43w7e0003l908vd1yq26q: closed,
  // Dan & John's Wings (135 First Ave) https://evgrieve.com/2024/04/dan-johns-has-closed-its-original-east.html
  clelwlbyj0000jy08s4f7fexz: closed,
  // EBBS Brewing Co. (182 N 8th St, Brooklyn) https://ny.eater.com/venue/100479/ebbs-brewing-co
  clc5jezhc0000l7085epvbzi4: closed,
  // Stout NYC https://www.stoutnyc.com/location/stout-nyc-penn-station/
  [stout.oldSpotId]: {
    venue: {
      closed: true,
      note: "Stout NYC moved to 215 W 35th St. These ratings are for the former location at 133 W 33rd St.",
    },
  },
  // Triona's https://easttrionasnyc.com/
  [trionas.oldSpotId]: {
    venue: {
      closed: true,
      note: "Triona's moved to 190 Third Ave. These ratings are for the former location at 192 Third Ave.",
    },
  },
  // Ace's Pizza https://www.acespizzaspot.com/
  clao6op3n002408lbsk585e0m: {
    location: { city: "Brooklyn", address: "637 Driggs Ave, Brooklyn, NY 11211" },
  },
  // Rove https://www.rove7227.com/
  cl8qi7c3p002409josab2wevi: {
    location: { city: "Queens", address: "72-27 Austin St, Forest Hills, NY 11375" },
  },
  // Keg & Lantern Brewing https://www.kegandlanternbrooklyn.com/location/southside-williamsburg/
  cld5c4twb0000l608td7voqzj: {
    location: { city: "Brooklyn", address: "104 S 4th St, Brooklyn, NY 11249" },
  },
  // Keg & Lantern Brewing Company https://www.kegandlanternbrooklyn.com/location/the-keg-and-lantern-greenpoint/
  clc59mi5f0001mi094apps4w4: {
    location: { city: "Brooklyn", address: "97 Nassau Ave, Brooklyn, NY 11222" },
  },
  // Threes Brewing Greenpoint https://threesbrewing.com/pages/greenpoint
  clb7cy2q3005408mervz5xfqu: {
    location: { city: "Brooklyn", address: "113 Franklin St, Brooklyn, NY 11222" },
  },
};

export function isClosedSpot(id: string) {
  return corrections[id]?.venue?.closed === true;
}

export function normalizeSpot<T extends { id: string; city: string; place: object | null }>(
  spot: T
): Omit<T, "city" | "place"> & { city: string; place: T["place"] | null; venue?: Venue } {
  const { venue, location } = corrections[spot.id] ?? {};
  let place = spot.place;
  if (venue?.mobile || venue?.closed) {
    place = null;
  } else if (location && place) {
    place = {
      ...place,
      ...("city" in place && { city: location.city }),
      ...("address" in place && { address: location.address }),
    };
  }
  return {
    ...spot,
    city: venue?.mobile?.area ?? location?.city ?? spot.city,
    place,
    ...(venue && { venue }),
  };
}

export const spotIdsWithoutFixedLocation = Object.keys(corrections).filter(
  (id) => isClosedSpot(id) || corrections[id]?.venue?.mobile
);
