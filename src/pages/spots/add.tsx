import { useCallback, useEffect, useRef, useState } from "react";
import { trackVisit, whenPageVisible, type GuideVisit } from "@/lib/guideVisit";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ContributionSignIn } from "@/components/ContributionSignIn";
import { AddSpotForm } from "../../components/AddSpotForm";
import { Loading } from "../../components/Loading";
import { useRouter } from "next/router";
import { Layout } from "../../components/Layout";
import { NextSeo } from "@/components/Seo";
import { GoogleMapsApiProvider } from "../../components/GoogleMapsApiProvider";

const AddSpot = () => (
  <>
    <NextSeo title="Add a wing spot" noindex />
    <AddSpotContent />
  </>
);

const AddSpotContent = () => {
  const router = useRouter();
  const [mapsFailed, setMapsFailed] = useState(false);
  const handleMapsError = useCallback(() => setMapsFailed(true), []);
  const { data: session, status } = useSession();
  const formVisit = useRef<GuideVisit | undefined>(undefined);
  useEffect(() => {
    if (!router.isReady) return;
    return whenPageVisible(() => {
      formVisit.current = trackVisit("spotStart");
    });
  }, [router.isReady, router.query.c, router.query.utm_campaign]);

  if (status === "loading") {
    return <Loading />;
  }
  const userId = session?.user?.id;
  if (!userId) {
    return (
      <Layout>
        <ContributionSignIn />
      </Layout>
    );
  }
  return (
    <Layout>
      <h1 className="text-3xl font-black">Add Spot</h1>
      <div className="h-4" />
      {mapsFailed ? (
        <p role="alert">
          Place search is unavailable.{" "}
          <Link className="underline" href="/spots">Back to spots</Link>
        </p>
      ) : (
        <GoogleMapsApiProvider onError={handleMapsError}>
          <AddSpotForm
            getVisit={() => trackVisit("visit", formVisit.current)}
            onSuccess={(spotId) => void router.push(`/spots/${spotId}`)}
          />
        </GoogleMapsApiProvider>
      )}
    </Layout>
  );
};

export default AddSpot;
