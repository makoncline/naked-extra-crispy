import { recordVisit } from "../../recordVisit";
import { visit } from "../../../lib/guideVisit";
import { siteConfig } from "../../../siteConfig";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "../trpc";
import { sendEmail } from "../../sendEmail";
import { Prisma } from "@prisma/client";
import getDistance from "geolib/es/getDistance";
import { setTimeout as delay } from "node:timers/promises";
import { isClosedSpot, relocatedVenue } from "../../venueDetails";
import { addSpotInputSchema } from "../../../components/AddSpotForm";

export const authRouter = router({
  getSession: publicProcedure.query(({ ctx }) => {
    return ctx.session;
  }),
  createSpot: protectedProcedure
    .input(addSpotInputSchema)
    .mutation(async ({ input, ctx }) => {
      const { placeId, ...details } = input;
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
        return { id: spot.id };
      }

      const existing = await ctx.prisma.place.findUnique({
        where: move?.place ?? { id: placeId },
        select: { spotId: true },
      });
      if (!existing || (move && isClosedSpot(existing.spotId))) throw failure;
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
            select: {
              id: true,
              name: true,
              city: true,
              state: true,
            },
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
      return wing;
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
          spotId: true,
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

      return {
        id: wing.id,
        spotId: wing.spotId,
      };
    }),
});
