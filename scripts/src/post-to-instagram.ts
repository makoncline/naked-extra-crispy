import { IgApiClient } from "instagram-private-api";
import { z } from "zod";
import fetch from "cross-fetch";
import * as dotenv from "dotenv";

dotenv.config();

const POST_TYPE = "ig-post";
const NAKED_EXTRA_CRISPY_URL = "https://nakedextracrispy.com";
const GET_POST_DATA_URL = `${NAKED_EXTRA_CRISPY_URL}/api/social/next-post`;
const MARK_POSTED_URL = `${NAKED_EXTRA_CRISPY_URL}/api/social/posted`;
const SEND_EMAIL_URL = "https://send-to-makon.vercel.app/api/send-email";

const postDataSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  state: z.string(),
  caption: z.string(),
  images: z.object({
    main: z.string(),
    drum: z.string().nullable(),
    flat: z.string().nullable(),
  }),
  lat: z.number(),
  lng: z.number(),
});

const envSchema = z.object({
  IG_USERNAME: z.string(),
  IG_PASSWORD: z.string(),
  NAKEDEXTRACRISPY_AUTH_KEY: z.string(),
});
const env = envSchema.parse(process.env);

const ig = new IgApiClient();

const notify = (subject: string, message: string) => {
  if (process.env.NODE_ENV === "test" || process.env.EMAILS_ENABLED !== "true") return;
  const query = new URLSearchParams({ subject, message });
  void fetch(`${SEND_EMAIL_URL}?${query}`).catch(() => console.error("Email delivery failed"));
};

const main = async () => {
  try {
    const postData = await getPostData();

    if (!postData) {
      console.log("No ratings to publish.");
      return;
    }
    const { lat, lng, name, caption, images, id } = postData;
    const imageUrls = [images.main, images.drum, images.flat].filter(
      Boolean
    ) as string[];
    const photoArrayBuffers = await Promise.all(
      imageUrls.map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Could not load photo (HTTP ${response.status}).`);
        return response.arrayBuffer();
      })
    );
    const photoBuffers = photoArrayBuffers.map((buffer) => Buffer.from(buffer));
    const albumPhotoItems = photoBuffers.map((buffer) => ({ file: buffer }));

    await loginToInstagram();
    const location = await getLocation(lat, lng, name);

    if (albumPhotoItems.length === 1) {
      const publishPhotoOptions = {
        file: albumPhotoItems[0]?.file!,
        caption,
        location,
      };
      await ig.publish.photo(publishPhotoOptions);
    } else {
      await ig.publish.album({
        items: albumPhotoItems,
        caption,
        location,
      });
    }
    await markPosted(id);

    notify("IG Post Success!", `${NAKED_EXTRA_CRISPY_URL}/wings/${id}`);
  } catch (e) {
    process.exitCode = 1;
    const message = getErrorMessage(e);
    console.error(message);
    notify("IG Post Error!", message);
  }
};

const getLocation = async (lat: number, lng: number, name: string) => {
  console.log(
    "searching for location",
    JSON.stringify({ lat, lng, name }, null, 2),
    "..."
  );
  const locations = await ig.search.location(lat, lng, name);
  const validLocations = locations.filter((location) => {
    const { external_id, external_id_source, name, address, lat, lng } =
      location;
    if (external_id && external_id_source && name && address && lat && lng)
      return true;
    return false;
  });
  const location = validLocations[0];
  console.log("location", location);
  return location;
};

const loginToInstagram = async () => {
  console.log("logging in to instagram...");
  ig.state.generateDevice(env.IG_USERNAME);
  try {
    await ig.simulate.preLoginFlow();
  } catch (e) {
    // ignore
  }
  await ig.account.login(env.IG_USERNAME, env.IG_PASSWORD);
  try {
    await ig.simulate.postLoginFlow();
  } catch (e) {
    // ignore
  }
  console.log("logged in to instagram");
};

const getPostData = async () => {
  console.log("getting post data...");
  const response = await fetch(`${GET_POST_DATA_URL}?type=${POST_TYPE}`, {
    method: "GET",
    headers: {
      Authorization: `${env.NAKEDEXTRACRISPY_AUTH_KEY}`,
    },
  });
  if (!response.ok) throw new Error(`Could not load the next rating (HTTP ${response.status}).`);
  return postDataSchema.nullable().parse(await response.json());
};

const markPosted = async (wingId: string) => {
  console.log("marking posted...");
  const response = await fetch(
    `${MARK_POSTED_URL}?type=${POST_TYPE}&wingId=${wingId}`,
    {
      method: "POST",
      headers: {
        Authorization: `${env.NAKEDEXTRACRISPY_AUTH_KEY}`,
      },
    }
  );
  if (!response.ok || (await response.json())?.success !== true) {
    throw new Error(`Published rating ${wingId} but could not record it. Check before retrying.`);
  }
  console.log("Published and recorded rating", wingId);
};

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  return String(error);
};

main();
