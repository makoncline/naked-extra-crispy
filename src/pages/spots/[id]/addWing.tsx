import { useEffect, useRef } from "react";
import { trackVisit, whenPageVisible } from "@/lib/guideVisit";
import { NextPage, GetServerSidePropsContext } from "next";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ContributionSignIn } from "@/components/ContributionSignIn";
import { useRouter } from "next/router";
import { AddWingForm } from "../../../components/AddWingForm";
import { NextSeo } from "@/components/Seo";
import { UnlistedSpotPage } from "@/components/SpotSeo";
import { Layout } from "../../../components/Layout";
import { Loading } from "../../../components/Loading";
import { trpc } from "../../../utils/trpc";
import { isUnlistedSpot } from "@/server/venueDetails";

const AddWing: NextPage<{ spotId: string; unlisted: boolean }> = ({ spotId, unlisted }) => {
  if (unlisted) return <UnlistedSpotPage />;
  return (
    <>
      <NextSeo title="Add a wing rating" noindex />
      <Layout>
        <RatingContent spotId={spotId} />
      </Layout>
    </>
  );
};

const RatingContent = ({ spotId }: { spotId: string }) => {
  const router = useRouter();
  const { data: spot, isLoading, refetch } = trpc.public.getSpotName.useQuery(
    { spotId },
    { retry: false }
  );
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const startedSpot = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!spot || spot.closed || status === "loading" || userId || startedSpot.current === spotId) return;
    return whenPageVisible(() => {
      startedSpot.current = spotId;
      trackVisit("ratingStart");
    });
  }, [spot, status, userId, spotId]);

  if (isLoading) return <Loading />;
  if (!spot) {
    return (
      <div className="mx-auto grid max-w-lg justify-items-start gap-5">
        <h1>We could not load this spot</h1>
        <p>Try again or find the restaurant in the list of wing spots.</p>
        <button type="button" className="punch dice" onClick={() => void refetch()}>
          Try again
        </button>
        <Link href="/spots" className="font-bold underline">Back to spots</Link>
      </div>
    );
  }
  if (spot.closed) {
    return (
      <div className="mx-auto grid max-w-lg justify-items-start gap-5 wrap-anywhere">
        <h1>{spot.name}</h1>
        <p>This location has closed. You can still read past ratings.</p>
        <Link href={`/spots/${spot.id}`} className="font-bold underline">Back to spot</Link>
      </div>
    );
  }
  if (status === "loading") return <Loading />;
  if (!userId) return <ContributionSignIn spot={{ id: spotId, name: spot.name }} />;

  return (
    <>
      <h1 className="text-3xl font-black">{spot.name}</h1>
      <div className="h-4" />
      <AddWingForm
        spotId={spotId}
        spotName={spot.name}
        onSuccess={() => void router.push(`/spots/${spotId}`)}
      />
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { id } = context.params || {};

  if (typeof id !== "string") {
    return { notFound: true };
  }

  return {
    props: { spotId: id, unlisted: isUnlistedSpot(id) },
  };
}

export default AddWing;
