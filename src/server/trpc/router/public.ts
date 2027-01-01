import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, publicProcedure } from "../trpc";
import { siteConfig } from "../../../siteConfig";
import { sendEmail } from "../../sendEmail";
import { limitToOneDecimal } from "../../../lib/limitToDecimal";
import { isClosedSpot, isInactiveSpot, isUnlistedSpot, normalizeSpot } from "../../venueDetails";
import { maxRatingsBatch, ratingsPageSize } from "../../../lib/ratingsQuery";
import { Prisma } from "@prisma/client";

const defaultUserSelect = Prisma.validator<Prisma.UserDefaultArgs>()({
  select: {
    id: true,
    name: true,
  },
});

const defaultImagesSelect = Prisma.validator<Prisma.ImageDefaultArgs>()({
  select: {
    id: true,
    key: true,
    type: true,
  },
});

const defaultWingsSelect = Prisma.validator<Prisma.WingDefaultArgs>()({
  select: {
    id: true,
    review: true,
    rating: true,
    createdAt: true,
    user: {
      select: {
        id: true,
        name: true,
      },
    },
    images: { ...defaultImagesSelect, orderBy: { createdAt: "asc" } },
    spot: {
      select: {
        id: true,
        name: true,
        state: true,
        city: true,
        place: true,
      },
    },
  },
});

const defaultSpotDetailSelect = Prisma.validator<Prisma.SpotDefaultArgs>()({
  select: {
    id: true,
    name: true,
    state: true,
    city: true,
    createdAt: true,
    place: true,
    wings: { ...defaultWingsSelect, orderBy: { createdAt: "desc" } },
    user: defaultUserSelect,
    images: {
      where: { type: "main" },
      ...defaultImagesSelect,
      orderBy: { createdAt: "desc" },
    },
  },
});

const defaultSpotListSelect = Prisma.validator<Prisma.SpotDefaultArgs>()({
  select: {
    id: true,
    name: true,
    state: true,
    city: true,
    place: {
      select: {
        id: true,
        name: true,
        lat: true,
        lng: true,
        address: true,
      },
    },
    images: {
      where: { type: "main" },
      ...defaultImagesSelect,
      orderBy: { createdAt: "desc" },
    },
  },
});

export const publicRouter = router({
  sendFeedback: publicProcedure
    .input(z.object({ email: z.string().trim().email(), message: z.string().min(1) }))
    .mutation(({ input }) => sendEmail({ subject: `${siteConfig.title} Feedback`, ...input })),

  getAllSpots: publicProcedure.query(async ({ ctx }) => {
    const spots = await ctx.prisma.spot.findMany(defaultSpotListSelect);
    const wingStats = await ctx.prisma.wing.groupBy({
      by: ["spotId"],
      _max: { createdAt: true },
      _avg: {
        rating: true,
      },
      _count: {
        _all: true,
      },
    });
    const wingStatsBySpotId = new Map(
      wingStats.map((stat) => [stat.spotId, stat] as const)
    );

    return spots.filter((spot) => !isInactiveSpot(spot.id)).map((spot) => {
      const stat = wingStatsBySpotId.get(spot.id);
      const numWings = stat?._count._all ?? 0;
      const rating =
        stat?._avg.rating != null ? limitToOneDecimal(stat._avg.rating) : 0;
      const lastRatingYear = stat?._max.createdAt?.getUTCFullYear() ?? null;
      return { ...normalizeSpot(spot), rating, numWings, lastRatingYear };
    });
  }),
  getSpot: publicProcedure
    .input(z.object({ spotId: z.string() }))
    .query(async ({ input, ctx }) => {
      const spot = await ctx.prisma.spot.findFirstOrThrow({
        where: {
          id: input.spotId,
        },
        ...defaultSpotDetailSelect,
      });
      const ratings = spot.wings.map((wing) => wing.rating);
      const totalRating = ratings.reduce((acc, rating) => acc + rating, 0);
      const numWings = spot.wings.length;
      const roundedRating =
        numWings > 0 ? limitToOneDecimal(totalRating / numWings) : 0;
      return {
        ...normalizeSpot(spot),
        wings: spot.wings.map((wing) => ({ ...wing, spot: normalizeSpot(wing.spot) })),
        rating: roundedRating,
        numWings,
      };
    }),
  getSpotName: publicProcedure
    .input(z.object({ spotId: z.string() }))
    .query(async ({ input, ctx }) => {
      const spot = await ctx.prisma.spot.findFirstOrThrow({
        where: {
          id: input.spotId,
        },
        select: {
          id: true,
          name: true,
        },
      });
      return { ...spot, closed: isClosedSpot(spot.id), unlisted: isUnlistedSpot(spot.id) };
    }),
  getRatings: publicProcedure
    .input(z.object({
      sort: z.enum(["date", "rating"]),
      reverse: z.boolean(),
      cursor: z.object({
        id: z.string().min(1),
        take: z.number().int().min(1).max(maxRatingsBatch),
      }).optional(),
    }))
    .query(async ({ input: { sort, reverse, cursor }, ctx }) => {
      const direction = reverse ? "asc" : "desc";
      const [wings, total] = await Promise.all([
        ctx.prisma.wing.findMany({
          orderBy: [
            sort === "rating" ? { rating: direction } : { createdAt: direction },
            { id: direction },
          ],
          take: cursor?.take ?? ratingsPageSize,
          ...(cursor && { cursor: { id: cursor.id }, skip: 1 }),
          select: {
            id: true,
            createdAt: true,
            rating: true,
            review: true,
            images: { select: { key: true }, orderBy: { createdAt: "asc" } },
            spot: {
              select: {
                id: true,
                name: true,
                city: true,
                state: true,
                place: { select: { id: true, name: true } },
              },
            },
          },
        }),
        cursor ? null : ctx.prisma.wing.count(),
      ]);
      // Prisma returns no rows when the cursor rating was deleted.
      const incomplete = cursor != null && wings.length < cursor.take;
      return {
        wings: wings.map((wing) => ({ ...wing, spot: normalizeSpot(wing.spot) })),
        total,
        incomplete,
      };
    }),
  getAllWings: publicProcedure.query(async ({ ctx }) => {
    return await ctx.prisma.wing.findMany({
      ...defaultWingsSelect,
      orderBy: { createdAt: "asc" },
    });
  }),
  getWings: publicProcedure
    .input(z.object({ spotId: z.string() }))
    .query(async ({ input, ctx }) => {
      return await ctx.prisma.wing.findMany({
        where: {
          spot: {
            id: input.spotId,
          },
        },
        ...defaultWingsSelect,
      });
    }),
  getWing: publicProcedure
    .input(z.object({ wingId: z.string() }))
    .query(async ({ input, ctx }) => {
      const wing = await ctx.prisma.wing.findUnique({
        where: {
          id: input.wingId,
        },
        select: {
          ...defaultWingsSelect.select,
          user: { select: { id: true } },
        },
      });
      if (!wing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Rating not found." });
      }
      return { ...wing, spot: normalizeSpot(wing.spot) };
    }),
});
