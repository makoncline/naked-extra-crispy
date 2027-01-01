import type {
  GetStaticPaths,
  GetStaticPropsContext,
  InferGetStaticPropsType,
} from "next";
import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { trpc } from "../../utils/trpc";
import Error from "next/error";
import { Loading } from "../../components/Loading";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { Layout } from "../../components/Layout";
import { WingDisplay } from "../../components/WingDisplay";
import { TruckSchedule, VenueNote } from "@/components/SpotInfo";
import { toCloudinaryOgUrl } from "@/lib/cloudinary";
import { createServerSideHelpers } from "@trpc/react-query/server";
import { appRouter } from "../../server/trpc/router/_app";
import { createContextInner } from "../../server/trpc/context";
import { prisma } from "../../server/db/client";
import superjson from "superjson";
import { env } from "../../env/client.mjs";
import { siteConfig } from "../../siteConfig";
import { NextSeo } from "../../components/Seo";
import { Button } from "@/components/ui/button";

function reviewExcerpt(review: string) {
  const text = review.replace(/\s+/g, " ");
  if (text.length <= 160) return text;
  const end = text.lastIndexOf(" ", 159);
  return text.slice(0, end > 0 ? end : 159) + "…";
}

const Wing = (props: InferGetStaticPropsType<typeof getStaticProps>) => {
  const { id: wingId } = props;
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: session } = useSession();
  const { data: wing, isLoading } = trpc.public.getWing.useQuery({ wingId });
  const deleteWing = trpc.auth.deleteWing.useMutation();
  if (isLoading) {
    return <Loading />;
  }
  if (!wing) {
    return <Error statusCode={404} />;
  }
  const isCreator = session?.user?.id === wing.user.id;
  const handleDelete = async () => {
    const shouldDelete = window.confirm(
      "Delete this rating? This can't be undone."
    );
    if (!shouldDelete) {
      return;
    }
    try {
      const deletedWing = await deleteWing.mutateAsync({ wingId: wing.id });
      void utils.public.getAllWings.invalidate();
      void utils.public.getAllSpots.invalidate();
      void utils.public.getRatings.invalidate();
      void utils.public.getSpot.invalidate({ spotId: deletedWing.spotId });
      void router.push(`/spots/${deletedWing.spotId}`);
    } catch {
      // Ignore and keep the button available for retry.
    }
  };
  const { spot } = wing;
  const { closed, mobile } = spot.venue ?? {};
  const location = mobile ? `the ${mobile.area}` : `${spot.city}, ${spot.state}`;
  const photo = wing.images.find((image) => image.type === "main") ?? wing.images[0];
  const description = reviewExcerpt(
    wing.review.trim() ||
      `A diner gave the Buffalo wings at ${spot.name} in ${location} a score of ${wing.rating}/10.`
  );
  return (
    <>
      <NextSeo
        title={`${spot.name}${closed ? " (closed)" : ""} wing review – ${wing.rating}/10 | ${siteConfig.title}`}
        description={description}
        canonical={closed ? undefined : `${env.NEXT_PUBLIC_BASE_URL}/wings/${wing.id}`}
        noindex={closed}
        openGraph={{
          images: photo ? [{
            url: toCloudinaryOgUrl(photo.key),
            width: 1200,
            height: 630,
            type: "image/jpeg",
            alt: `Wings at ${spot.name}`,
          }] : undefined,
        }}
      />
      <Layout>
        <h1 className="mb-2 wrap-anywhere">{spot.name}</h1>
        <VenueNote venue={spot.venue} />
        {mobile && <TruckSchedule name={spot.name} mobile={mobile} />}
        <div className="h-4" />
        <Button asChild>
          <Link href={`/spots/${spot.id}`}>View spot</Link>
        </Button>
        <div className="h-8" />
        <WingDisplay wing={wing} />
        <div className="h-8" />
        {isCreator && (
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={handleDelete}
              variant="ghost"
              disabled={deleteWing.isPending}
              className="h-auto p-0 text-xs text-muted-foreground underline underline-offset-2"
            >
              {deleteWing.isPending ? "Deleting rating…" : "Delete rating"}
            </Button>
          </div>
        )}
      </Layout>
    </>
  );
};

export async function getStaticProps(
  context: GetStaticPropsContext<{ id: string }>
) {
  const ssg = createServerSideHelpers({
    router: appRouter,
    ctx: await createContextInner({ session: null }),
    transformer: superjson,
  });
  const wingId = context.params?.id;
  if (!wingId) return { notFound: true } as const;
  try {
    await ssg.public.getWing.fetch({ wingId });
  } catch (error) {
    const cause = error instanceof TRPCError ? error.cause : error;
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2025") {
      return { notFound: true, revalidate: siteConfig.revalidate } as const;
    }
    throw error;
  }
  return {
    props: {
      trpcState: ssg.dehydrate(),
      id: wingId,
    },
    revalidate: siteConfig.revalidate,
  };
}

export const getStaticPaths: GetStaticPaths = async () => {
  const wings = await prisma.wing.findMany({
    select: {
      id: true,
    },
  });
  return {
    paths: wings.map((wing) => ({
      params: {
        id: wing.id,
      },
    })),
    fallback: "blocking",
  };
};

export default Wing;
