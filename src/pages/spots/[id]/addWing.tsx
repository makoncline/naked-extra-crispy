import { useEffect, useRef } from "react";
import { trackVisit, whenPageVisible } from "@/lib/guideVisit";
import { NextPage, GetServerSidePropsContext } from "next";
import { useSession, signIn } from "next-auth/react";
import { useRouter } from "next/router";
import { AddWingForm } from "../../../components/AddWingForm";
import { NextSeo } from "@/components/Seo";
import { Layout } from "../../../components/Layout";
import { Loading } from "../../../components/Loading";
import { trpc } from "../../../utils/trpc";

const AddWing: NextPage<{ spotId: string }> = ({ spotId }) => (
  <>
    <NextSeo title="Add a wing rating" noindex />
    <SignedInAddWing spotId={spotId} />
  </>
);

const SignedInAddWing = ({ spotId }: { spotId: string }) => {
  const router = useRouter();
  const { data: spot } = trpc.public.getSpotName.useQuery({ spotId });
  const { data: session, status } = useSession();
  const isLoading = status === "loading" || !spot;
  const userId = session?.user?.id;
  const signInSpot = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (isLoading || userId || signInSpot.current === spotId) return;
    return whenPageVisible(() => {
      signInSpot.current = spotId;
      trackVisit("ratingStart");
      void signIn("google");
    });
  }, [isLoading, userId, spotId]);
  if (isLoading || !userId) return <Loading />;
  return (
    <Layout>
      <h1 className="text-3xl font-black">{spot.name}</h1>
      <div className="h-4" />
      <AddWingForm
        spotId={spotId}
        spotName={spot!.name}
        onSuccess={() => void router.push(`/spots/${spotId}`)}
      />
    </Layout>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { id } = context.params || {};

  if (typeof id !== "string") {
    return { notFound: true };
  }

  return {
    props: { spotId: id },
  };
}

export default AddWing;
