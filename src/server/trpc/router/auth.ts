import { recordVisit } from "../../recordVisit";
import { cityGuideFor, cityGuides } from "../../../lib/cityGuides";
import { visit } from "../../../lib/guideVisit";
import { siteConfig } from "../../../siteConfig";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { Context } from "../context";
import { router, publicProcedure, protectedProcedure } from "../trpc";
import { sendEmail } from "../../sendEmail";
import { Prisma } from "@prisma/client";
import getDistance from "geolib/es/getDistance";
import { setTimeout as delay } from "node:timers/promises";
import { isClosedSpot, isUnlistedSpot, normalizeSpot, relocatedVenue } from "../../venueDetails";
import { addSpotInputSchema } from "../../../components/AddSpotForm";

function requireListedSpot(spotId: string) {
  if (isUnlistedSpot(spotId)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This spot is unlisted." });
  }
}

const ratingSpotSelect = {
  id: true,
  city: true,
  state: true,
  place: { select: { lat: true, lng: true } },
} as const;

async function revalidatePublicPages(
  revalidate: Context["revalidate"],
  spot?: Prisma.SpotGetPayload<{ select: typeof ratingSpotSelect }>,
  deletedWingId?: string
) {
  if (!revalidate) return;

  const pending: Record<string, string> = { home: "/", spots: "/spots", map: "/map" };
  if (spot) {
    pending.ratings = "/ratings";
    pending.spot = `/spots/${encodeURIComponent(spot.id)}`;
    try {
      // The guide must also lose the spot when its last rating is deleted.
      const guide = cityGuideFor({ ...normalizeSpot(spot), numWings: 1 });
      if (guide) pending.guide = cityGuides[guide].path;
    } catch {
      console.error("Could not identify the city guide for revalidation");
    }
  }
  if (deletedWingId) pending.wing = `/wings/${encodeURIComponent(deletedWingId)}`;

  const refreshes = Object.entries(pending).map(async ([page, path]) => {
    try {
      await revalidate(path);
    } catch {
      console.error("Public page revalidation failed", page);
    } finally {
      delete pending[page];
    }
  });

  // Next.js can send a remote HEAD request without a timeout.
  const timer = new AbortController();
  try {
    await Promise.race([Promise.all(refreshes), delay(3000, undefined, { signal: timer.signal })]);
  } finally {
    timer.abort();
  }
  const timedOut = Object.keys(pending);
  if (timedOut.length) console.error("Public page revalidation timed out", timedOut);
}

export const authRouter = router({
  getSession: publicProcedure.query(({ ctx }) => {
    return ctx.session;
  }),
  createSpot: protectedProcedure
    .input(addSpotInputSchema.extend({ visit: visit.optional() }))
    .mutation(async ({ input, ctx }) => {
      const { placeId, visit: guideVisit, ...details } = input;
      if (!placeId || placeId !== placeId.trim() || placeId.startsWith("archived:")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid place ID." });
      }

      const move = relocatedVenue(placeId);
      const place = move?.place ?? { id: placeId, ...details };
      if (move && (
        details.name !== place.name ||
        details.city !== place.city ||
        details.state !== place.state ||
        details.address !== place.address ||
        getDistance(details, place) > 25
      )) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Select the current location." });
      }

      const create = (db: Prisma.TransactionClient) => db.spot.create({
        data: {
          userId: ctx.session.user.id,
          name: place.name.trim(),
          city: place.city.trim(),
          state: place.state,
          place: { create: place },
        },
        select: { id: true, user: true, name: true, state: true, city: true },
      });

      const save = () => move
        ? ctx.prisma.$transaction(async tx => {
            // Prisma's updateMany also changes the historical updatedAt timestamp.
            const changed = await tx.$executeRaw`
              UPDATE Place SET id = ${`archived:${placeId}`}
              WHERE id = ${placeId} AND spotId = ${move.oldSpotId}
            `;
            return changed === 1 ? create(tx) : null;
          })
        : create(ctx.prisma);

      const failure = new Error("Oops! Something went wrong. Please try again later.");
      let spot;
      for (let attempt = 0; ; attempt++) {
        try {
          spot = await save();
          break;
        } catch (error) {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw failure;
          if (error.code === "P2002") break;
          const busy = error.code === "P2034" ||
            (error.code === "P2010" && error.message.includes("SQLITE_BUSY"));
          if (!move || !busy || attempt >= 3) throw failure;
          await delay(25 * 2 ** attempt);
        }
      }

      if (spot) {
        void sendEmail({ spot, user: spot.user, address: place.address });
        if (guideVisit && process.env.VERCEL_ENV !== "preview" && !siteConfig.adminUserIds.includes(ctx.session.user.id)) {
          try {
            await recordVisit(ctx.prisma, guideVisit, "spotSaved");
          } catch {
            console.error("Could not count saved spot");
          }
        }
        await revalidatePublicPages(ctx.revalidate);
        return { id: spot.id };
      }

      const existing = await ctx.prisma.place.findUnique({
        where: move?.place ?? { id: placeId },
        select: { spotId: true },
      });
      if (!existing || (move && isClosedSpot(existing.spotId))) throw failure;
      requireListedSpot(existing.spotId);
      return { id: existing.spotId };
    }),
  createWing: protectedProcedure
    .input(
      z.object({
        spotId: z.string(),
        review: z.string(),
        rating: z.number().int().min(1).max(10),
        visit: visit.optional(),
        mainImageId: z.string().trim().min(1),
        drumImageId: z.string().nullable(),
        flatImageId: z.string().nullable(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { visit: guideVisit, mainImageId, drumImageId, flatImageId, ...wingReview } = input;
      const { spotId } = wingReview;
      requireListedSpot(spotId);
      if (isClosedSpot(spotId)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This location has closed.",
        });
      }
      const userId = ctx.session.user.id;
      const baseImageData = { userId, spotId };
      let images = [
        {
          ...baseImageData,
          key: mainImageId,
          type: "main",
        },
      ];
      if (drumImageId) {
        images.push({
          ...baseImageData,
          key: drumImageId,
          type: "drum",
        });
      }
      if (flatImageId) {
        images.push({
          ...baseImageData,
          key: flatImageId,
          type: "flat",
        });
      }
      const wing = await ctx.prisma.wing.create({
        data: {
          ...wingReview,
          userId,
          images: {
            create: images,
          },
        },
        select: {
          id: true,
          review: true,
          rating: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          spot: {
            select: { ...ratingSpotSelect, name: true },
          },
          images: {
            select: {
              key: true,
              type: true,
            },
          },
        },
      });
      void sendEmail({ spot: wing.spot, user: wing.user, wing });
      if (guideVisit && process.env.VERCEL_ENV !== "preview" && !siteConfig.adminUserIds.includes(userId)) {
        await recordVisit(ctx.prisma, guideVisit, "saved")
          .catch(() => console.error("Could not count saved rating"));
      }
      await revalidatePublicPages(ctx.revalidate, wing.spot);
      const { place: _place, ...spot } = wing.spot;
      return { ...wing, spot };
    }),
  deleteWing: protectedProcedure
    .input(
      z.object({
        wingId: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const wing = await ctx.prisma.wing.findFirst({
        where: {
          id: input.wingId,
        },
        select: {
          id: true,
          userId: true,
          spot: { select: ratingSpotSelect },
        },
      });

      if (!wing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Rating not found.",
        });
      }

      if (wing.userId !== ctx.session.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You can only delete your own ratings.",
        });
      }

      await ctx.prisma.wingSocialPost.deleteMany({
        where: {
          wingId: wing.id,
        },
      });
      await ctx.prisma.wing.delete({
        where: {
          id: wing.id,
        },
      });

      await revalidatePublicPages(ctx.revalidate, wing.spot, wing.id);
      return {
        id: wing.id,
        spotId: wing.spot.id,
      };
    }),
});
