type Venue = (
  | { closed: true; unlisted?: never }
  | { closed?: never; unlisted?: true }
) & {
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

const unlisted: Correction = {
  venue: { unlisted: true },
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

const peckish = {
  oldSpotId: "cm2m7uzii0001w94773u9kviy",
  place: {
    id: "ChIJy_u6mIPta4cRA41jjnW3KpU",
    name: "Peckish Pizza and Wings - Boulder",
    city: "Boulder",
    state: "CO",
    address: "1119 13th St, Boulder, CO 80302, USA",
    lat: 40.0076426,
    lng: -105.2765195,
  },
};

export function relocatedVenue(placeId: string) {
  return [stout, trionas, peckish].find(move => move.place.id === placeId && isClosedSpot(move.oldSpotId));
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

  // Langdon Street Tavern https://www.sevendaysvt.com/food-drink/foodnews/jjs-to-replace-shuttered-langdon-street-tavern-in-montpelier/
  cl8qbuupv0189ebrk9o9dq8nh: closed,
  // Orient Garden. Kenzo now occupies Suite 201B. https://kenzothaisushi.com/
  clehsupiv0003ld08x0qhbdch: closed,
  // Rum Bar and Grill. Sammy’s replaced it in CLT Concourse D. https://www.cltairport.com/news/stories/item/clts-top-10-moments-of-2025/
  cleiud61t0002l908i9yiqgga: closed,
  // Iron Hill Brewery & Restaurant https://www.inquirer.com/food/restaurants/iron-hill-closes-voorhees-chestnut-hill-newark-20250910.html
  clem76bze0001jz08pe563o8w: closed,
  // The Dirty Byrd https://gazette.com/2024/06/13/2-restaurants-taking-over-vacant-spaces-in-downtown-colorado-springs/
  cljeore6a0001lh08saejxd17: closed,
  // Wingnutz Buffalo - Amherst. The new location has a different place ID. https://papaspizzaoven.com/locations/
  clj1vahod0000jq084n6hbjoj: {
    venue: {
      closed: true,
      note: "Wingnutz no longer operates at 2675 Niagara Falls Blvd. These ratings apply only to that former location.",
    },
  },
  // Tammy's Grill LLC https://www.btw21.com/post/breaking-tammy-s-grill-llc-food-truck-is-back-and-ready-to-serve-the-community
  clrfl6mg80005jl085szphkk5: {
    venue: {
      closed: true,
      note: "This storefront has closed. The owner later ran a food truck.",
    },
  },
  // Peckish https://www.peckishco.com/boulder https://thehillboulder.com/explore/dining
  [peckish.oldSpotId]: {
    venue: {
      closed: true,
      note: "Peckish moved to 1119 13th St. This rating is for the former location at 1320 College Ave.",
    },
  },

  // Boonies Wild West https://www.booniesfl.com/
  clbsaymwr003608mlmn9vidhk: {
    location: {
      city: "Loxahatchee Groves",
      address: "14555 Southern Blvd, Loxahatchee Groves, FL 33470",
    },
  },
  // Bonefish Mac's Sports Grille https://www.bonefishmacs.com/contact-us/
  clbtmtv0b002508l6xij9fgau: {
    location: { city: "Coral Springs", address: "6174 W Sample Rd, Coral Springs, FL 33067" },
  },
  // Sweet Liberty Drinks & Supply Company https://www.mysweetliberty.com/
  clbvkoo6o007008mdjeyfmsa4: {
    location: { city: "Miami Beach", address: "237-B 20th St, Miami Beach, FL 33139" },
  },

  // No verified venue for New York or zzzzz.
  clfcxcx0v0006mf085xtaigbh: unlisted,
  clef07mg20001lf08o9q69f34: unlisted,
};

export function isClosedSpot(id: string) {
  return corrections[id]?.venue?.closed === true;
}

export function isUnlistedSpot(id: string) {
  return corrections[id]?.venue?.unlisted === true;
}

export function isInactiveSpot(id: string) {
  return isClosedSpot(id) || isUnlistedSpot(id);
}

export function normalizeSpot<T extends { id: string; city: string; place: object | null }>(
  spot: T
): Omit<T, "city" | "place"> & { city: string; place: T["place"] | null; venue?: Venue } {
  const { venue, location } = corrections[spot.id] ?? {};
  let place = spot.place;
  if (venue?.mobile || isInactiveSpot(spot.id)) {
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
  (id) => isInactiveSpot(id) || corrections[id]?.venue?.mobile
);
