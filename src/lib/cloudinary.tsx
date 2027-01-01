import { buildUrl } from "cloudinary-build-url";
import { siteConfig } from "../siteConfig";

const baseOptions = {
  cloud: {
    cloudName: siteConfig.cloudinaryCloudName,
  },
};

export const toCloudinaryUrl = (imageId: string, size: number) =>
  buildUrl(imageId, {
    ...baseOptions,
    transformations: {
      resize: {
        type: "fill",
        width: size * 2,
        height: size * 2,
        aspectRatio: "1:1",
      },
      quality: "auto",
      format: "auto",
    },
  });

export const toCloudinaryOgUrl = (imageId: string) =>
  buildUrl(imageId, {
    ...baseOptions,
    transformations: {
      resize: { type: "fill", width: 1200, height: 630 },
      gravity: "auto",
      quality: "auto",
      format: "jpg",
    },
  });

export const toCloudinaryUrlForIg = (imageId: string) =>
  buildUrl(imageId, {
    ...baseOptions,
    transformations: {
      format: "jpg",
    },
  });
