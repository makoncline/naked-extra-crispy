import { recordVisit } from "../../recordVisit";
import { visit } from "../../../lib/guideVisit";
import { siteConfig } from "../../../siteConfig";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "../trpc";
import { sendEmail } from "../../sendEmail";
import { isClosedSpot } from "../../venueDetails";
import { addSpotInputSchema } from "../../../components/AddSpotForm";

export const authRouter = router({
  getSession: publicProcedure.query(({ ctx }) => {
    return ctx.session;
  }),
  createSpot: protectedProcedure
    .input(addSpotInputSchema)
    .mutation(async ({ input, ctx }) => {
      const { placeId, lat, lng, name, city, state, address } = input;
      try {
        const spot = await ctx.prisma.spot.create({
          data: {
            userId: ctx.session.user.id,
            name: input.name.trim(),
            city: input.city.trim(),
            state,
            place: {
              create: {
                id: placeId,
                lat,
                lng,
                name,
                city,
                state,
                address,
              },
            },
          },
          select: {
            id: true,
            user: true,
            name: true,
            state: true,
            city: true,
          },
        });
        void sendEmail({ spot, user: spot.user, address });
        return { id: spot.id };
      } catch (e: any) {
        const genericError = new Error(
          "Oops! Something went wrong. Please try again later."
        );
        if (e.code === "P2002") {
          // if the sport already exists, find the existing spot and return it
          const spotAlreadyExists = await ctx.prisma.spot
            .findFirstOrThrow({
              where: {
                place: {
                  id: placeId,
                },
              },
              select: {
                id: true,
              },
            })
            .catch((e) => {
              throw genericError;
            });
          return spotAlreadyExists;
        } else {
          throw genericError;
        }
      }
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
