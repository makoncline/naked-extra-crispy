import { trackVisit, whenPageVisible, type GuideVisit } from "@/lib/guideVisit";
import { trpc } from "../utils/trpc";
import { useForm, useWatch, SubmitHandler } from "react-hook-form";
import React from "react";
import { Rating } from "./Rating";
import { ImageUpload } from "./ImageUpload";
import { ImageUploadLabel } from "./ImageUploadLabel";
import mainWing from "../../public/mainWing.webp";
import drumWing from "../../public/drumWing.webp";
import flatWing from "../../public/flatWing.webp";
import { getRatingDescription } from "../lib/getRatingDescription";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

export type AddWFormInputs = {
  spotId: string;
  review: string;
  rating: number;
  mainImageId: string;
  drumImageId: string;
  flatImageId: string;
};

export const AddWingForm = ({
  spotId,
  onSuccess,
}: {
  spotId: string;
  spotName: string;
  onSuccess: () => void;
}) => {
  const formVisit = React.useRef<GuideVisit | undefined>(undefined);
  React.useEffect(() => {
    formVisit.current = undefined;
    return whenPageVisible(() => {
      formVisit.current = trackVisit("formView");
    });
  }, [spotId]);
  const [isMainUploading, setIsMainUploading] = React.useState(false);
  const [isDrumUploading, setIsDrumUploading] = React.useState(false);
  const [isFlatUploading, setIsFlatUploading] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
    setValue,
  } = useForm<AddWFormInputs>();
  const watchReview = useWatch({ control, name: "review" });
  const watchRating = useWatch({ control, name: "rating" });
  const utils = trpc.useContext();
  const createWing = trpc.auth.createWing.useMutation({
    onSuccess: () => {
      void utils.invalidate();
    },
  });
  const handleRatingChange = (rating: number) => {
    setValue("rating", rating, { shouldValidate: true });
  };
  const onSubmit: SubmitHandler<AddWFormInputs> = async (data) => {
    setSubmitError(null);
    try {
      await createWing.mutateAsync({ ...data, visit: trackVisit("visit", formVisit.current) });
      onSuccess();
    } catch {
      setSubmitError("Failed to add rating");
    }
  };
  const isUploading = isMainUploading || isDrumUploading || isFlatUploading;
  return (
    <div className="grid gap-4">
      <form id="add-wing" className="grid gap-4">
        <input
          {...register("spotId", { required: true })}
          value={spotId}
          hidden
          readOnly
        />
        <input
          {...register("rating", {
            required: {
              value: true,
              message: "How were the wings? Enter a rating.",
            },
          })}
          id="rating"
          hidden
          readOnly
        />
        <input
          {...register("mainImageId", {
            required: {
              value: true,
              message:
                "A picture is worth a thousand words. Upload a main photo.",
            },
          })}
          hidden
          readOnly
        />
        <input {...register("drumImageId")} hidden readOnly />
        <input {...register("flatImageId")} hidden readOnly />

        <Card className="border-input p-4">
          <Rating aria-label="rating" onChange={handleRatingChange} />
          {!watchRating && !errors.rating && (
            <span className="text-sm text-muted-foreground">Select your rating</span>
          )}
          {watchRating && watchRating === 7 ? (
            <p className="text-sm text-destructive">
              Come on… choose something besides 7.
            </p>
          ) : (
            <span className="text-sm text-muted-foreground">
              {getRatingDescription(watchRating)}
            </span>
          )}

          {errors.rating && (
            <p className="text-sm text-destructive">{errors.rating.message}</p>
          )}
        </Card>

        <div className="grid gap-2">
          <Textarea
            aria-label="review"
            {...register("review")}
            placeholder="How was the crunch? Tell us about the sauce, the dip, and what you’d order next time."
            className="min-h-32 bg-card text-base"
          />
          {!watchReview && (
            <span className="text-sm text-muted-foreground">
              Were they crispy? How was the sauce? Leave a review.
            </span>
          )}
          {watchReview && watchReview.length < 60 && (
            <p className="text-sm text-amber-800">
              Don&apos;t leave us hanging - what else you got?
            </p>
          )}
          {watchReview && watchReview.length >= 60 && (
            <p className="text-sm text-emerald-800">
              Now you&apos;re rolling - got any more to add?
            </p>
          )}
        </div>
      </form>

      <h2 className="text-xl font-semibold">Attach Photos</h2>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <div className="grid gap-2">
          <ImageUpload.Root
            id="main"
            onUploadSuccess={(id) => {
              trackVisit("photo", formVisit.current);
              setValue("mainImageId", id, { shouldValidate: true });
            }}
            setUploading={(uploading) => setIsMainUploading(uploading)}
          >
            <ImageUpload.Preview />
            <ImageUpload.Idle>
              <ImageUpload.Trigger>
                <ImageUploadLabel image={mainWing} type="Main" />
              </ImageUpload.Trigger>
              <ImageUpload.Input />
            </ImageUpload.Idle>
            <ImageUpload.Dialog>
              <ImageUpload.Crop />
              <ImageUpload.Error />
              <ImageUpload.Actions />
            </ImageUpload.Dialog>
          </ImageUpload.Root>
          {errors.mainImageId && (
            <p className="text-sm text-destructive">{errors.mainImageId.message}</p>
          )}
        </div>

        <div>
          <ImageUpload.Root
            id="drum"
            onUploadSuccess={(id) => {
              setValue("drumImageId", id);
            }}
            setUploading={(uploading) => setIsDrumUploading(uploading)}
          >
            <ImageUpload.Preview />
            <ImageUpload.Idle>
              <ImageUpload.Trigger>
                <ImageUploadLabel image={drumWing} type="Drum" />
              </ImageUpload.Trigger>
              <ImageUpload.Input />
            </ImageUpload.Idle>
            <ImageUpload.Dialog>
              <ImageUpload.Crop />
              <ImageUpload.Error />
              <ImageUpload.Actions />
            </ImageUpload.Dialog>
          </ImageUpload.Root>
        </div>

        <div>
          <ImageUpload.Root
            id="flat"
            onUploadSuccess={(id) => {
              setValue("flatImageId", id);
            }}
            setUploading={(uploading) => setIsFlatUploading(uploading)}
          >
            <ImageUpload.Preview />
            <ImageUpload.Idle>
              <ImageUpload.Trigger>
                <ImageUploadLabel image={flatWing} type="Flat" />
              </ImageUpload.Trigger>
              <ImageUpload.Input />
            </ImageUpload.Idle>
            <ImageUpload.Dialog>
              <ImageUpload.Crop />
              <ImageUpload.Error />
              <ImageUpload.Actions />
            </ImageUpload.Dialog>
          </ImageUpload.Root>
        </div>
      </div>

      <form>
        <Button
          type="submit"
          onClick={(event) => void handleSubmit(onSubmit)(event)}
          form="add-wing"
          disabled={isUploading || createWing.isPending}
        >
          {createWing.isPending ? "Submitting..." : "Submit"}
        </Button>
      </form>

      {submitError && <p className="text-sm text-destructive">{submitError}</p>}
      {Object.keys(errors).length > 0 &&
        Object.entries(errors).map(([key, error]) => (
          <div key={key}>
            <p className="text-sm text-destructive">{error.message}</p>
          </div>
        ))}
    </div>
  );
};
