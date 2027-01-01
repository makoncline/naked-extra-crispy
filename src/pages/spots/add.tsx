import { useSession, signIn } from "next-auth/react";
import { AddSpotForm } from "../../components/AddSpotForm";
import { Loading } from "../../components/Loading";
import { useRouter } from "next/router";
import { Layout } from "../../components/Layout";
import { NextSeo } from "@/components/Seo";
import { GoogleMapsApiProvider } from "../../components/GoogleMapsApiProvider";

const AddSpot = () => (
  <>
    <NextSeo title="Add a wing spot" noindex />
    <SignedInAddSpot />
  </>
);

const SignedInAddSpot = () => {
  const router = useRouter();
  const { data: session, status } = useSession();
  if (status === "loading") {
    return <Loading />;
  }
  const userId = session?.user?.id;
  if (!userId) {
    void signIn("google");
    return null;
  }
  return (
    <GoogleMapsApiProvider>
      <Layout>
        <h1 className="text-3xl font-black">Add Spot</h1>
        <div className="h-4" />
        <AddSpotForm
          onSuccess={(spotId) => void router.push(`/spots/${spotId}`)}
        />
      </Layout>
    </GoogleMapsApiProvider>
  );
};

export default AddSpot;
