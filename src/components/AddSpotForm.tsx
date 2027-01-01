import { trpc } from "../utils/trpc";
import React from "react";
import { PlacesAutocomplete } from "./PlacesAutocomplete";
import { getPlaceGeoDataById } from "../lib/getPlaceDataById";
import type { GuideVisit } from "../lib/guideVisit";
import { useGoogleMapsApi } from "./GoogleMapsApiProvider";
import { Spinner } from "./Spiner";
import { z } from "zod";
import { Button } from "@/components/ui/button";

export const addSpotInputSchema = z.object({
  name: z.string(),
  state: z.string().min(1).max(2),
  city: z.string().min(1),
  placeId: z.string(),
  lat: z.number(),
  lng: z.number(),
  address: z.string(),
});
type AddSpotInput = z.infer<typeof addSpotInputSchema>;

export const AddSpotForm = ({
  getVisit,
  onSuccess,
}: {
  getVisit: () => GuideVisit | undefined;
  onSuccess: (spotId: string) => void;
}) => {
  const { isGoogleMapsApiReady } = useGoogleMapsApi();
  const [place, setPlace] = React.useState<AddSpotInput | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lookupId = React.useRef(0);
  const saving = React.useRef(false);
  const utils = trpc.useContext();
  const createSpot = trpc.auth.createSpot.useMutation({
    onSuccess: () => {
      void utils.invalidate();
    },
  });
  const isSaving = createSpot.isPending || createSpot.isSuccess;

  React.useEffect(() => {
    return () => {
      lookupId.current = 0;
    };
  }, []);

  const onSelectPlace = async (prediction: google.maps.places.AutocompletePrediction | null) => {
    if (saving.current) return;
    const id = ++lookupId.current;
    setPlace(null);
    setError(null);
    setChecking(!!prediction);
    if (!prediction) return;

    try {
      const geoData = await getPlaceGeoDataById(prediction.place_id);
      if (id !== lookupId.current) return;
      const name = prediction.structured_formatting.main_text;
      setPlace(addSpotInputSchema.parse({ name, ...geoData }));
    } catch {
      if (id !== lookupId.current) return;
      setError("Could not verify this address. Select the spot again or try another spot.");
    }
    setChecking(false);
  };

  const onSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!place || saving.current) return;
    saving.current = true;
    setError(null);
    try {
      const { id: spotId } = await createSpot.mutateAsync({ ...place, visit: getVisit() });
      onSuccess(spotId);
    } catch (error) {
      saving.current = false;
      setError(error instanceof Error ? error.message : "Failed to add spot");
    }
  };

  if (!isGoogleMapsApiReady) {
    return (
      <div className="flex h-24 w-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid w-full max-w-md gap-4">
      <PlacesAutocomplete onSelectPlace={onSelectPlace} disabled={isSaving} />
      {(checking || place) && (
        <p role="status" className="text-sm text-muted-foreground">
          {checking ? "Checking address…" : place?.address}
        </p>
      )}
      <Button type="submit" disabled={!place || isSaving}>
        {isSaving ? "Adding spot…" : "Add spot"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
};
