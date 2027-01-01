import { trackVisit, whenPageVisible, type GuideVisit } from "@/lib/guideVisit";
import { trpc } from "../utils/trpc";
import { useForm, useWatch, type SubmitHandler } from "react-hook-form";
import React from "react";
import { Rating } from "./Rating";
import { ImageUpload } from "./ImageUpload";
import { ImageUploadLabel } from "./ImageUploadLabel";
import mainWing from "../../public/mainWing.webp";
import drumWing from "../../public/drumWing.webp";
import flatWing from "../../public/flatWing.webp";
import { Textarea } from "@/components/ui/textarea";

export type AddWFormInputs = {
  spotId: string;
  review: string;
  rating: number;
  mainImageId: string;
  drumImageId: string;
  flatImageId: string;
};

const photos = [
  { id: "main", label: "Main", image: mainWing },
  { id: "drum", label: "Drum", image: drumWing },
  { id: "flat", label: "Flat", image: flatWing },
] as const;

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

  const [isUploading, setUploading] = React.useState(false);
  const saving = React.useRef(false);
  const scoreGroup = React.useRef<HTMLFieldSetElement>(null);
  const photoGroup = React.useRef<HTMLFieldSetElement>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
    setValue,
  } = useForm<AddWFormInputs>({ shouldFocusError: false });
  const rating = useWatch({ control, name: "rating" });
  const utils = trpc.useContext();
  const createWing = trpc.auth.createWing.useMutation({
    onSuccess: () => {
      void utils.invalidate();
    },
  });
  const isSaving = createWing.isPending || createWing.isSuccess;
  const onSubmit: SubmitHandler<AddWFormInputs> = async (data) => {
    if (isUploading || saving.current) return;
    saving.current = true;
    try {
      await createWing.mutateAsync({ ...data, visit: trackVisit("visit", formVisit.current) });
    } catch {
      saving.current = false;
      return;
    }
    onSuccess();
  };

  return (
    <form
      id="add-wing"
      className="grid max-w-lg gap-5"
      onSubmit={(event) => void handleSubmit(onSubmit, (invalid) => {
        const group = invalid.rating ? scoreGroup.current : photoGroup.current;
        group?.focus({ preventScroll: true });
        group?.scrollIntoView({ block: "center" });
      })(event)}
    >
      <input {...register("spotId", { required: true })} value={spotId} type="hidden" />
      <input {...register("rating", { required: "Choose a score from 1 to 10." })} type="hidden" />
      <input {...register("mainImageId", { required: "Add a main photo." })} type="hidden" />
      <input {...register("drumImageId")} type="hidden" />
      <input {...register("flatImageId")} type="hidden" />

      <fieldset
        ref={scoreGroup}
        tabIndex={-1}
        disabled={isSaving}
        aria-describedby={errors.rating ? "score-error" : undefined}
        className="min-w-0"
      >
        <legend className="mb-2 font-bold">
          Score (1–10) <span className="text-sm font-normal">Required</span>
        </legend>
        <Rating onChange={(value) => setValue("rating", value, { shouldValidate: true })} />
        {rating && <p className="mt-1 text-sm font-bold" aria-live="polite">{rating} out of 10</p>}
        {errors.rating && (
          <p id="score-error" role="alert" className="mt-1 font-bold text-destructive">
            {errors.rating.message}
          </p>
        )}
      </fieldset>

      <fieldset
        ref={photoGroup}
        tabIndex={-1}
        disabled={isSaving}
        aria-describedby={errors.mainImageId ? "photo-error" : undefined}
        className="min-w-0"
      >
        <legend className="mb-2 font-bold">Wing photos</legend>
        <div className="grid grid-cols-3 items-start gap-2 sm:gap-4">
          {photos.map(({ id, label, image }) => (
            <ImageUpload
              key={id}
              id={id}
              setUploading={setUploading}
              onChange={(publicId) => {
                if (id === "main" && publicId) trackVisit("photo", formVisit.current);
                setValue(`${id}ImageId`, publicId, { shouldValidate: true });
              }}
            >
              <ImageUploadLabel image={image} type={label} required={id === "main"} />
            </ImageUpload>
          ))}
        </div>
        {errors.mainImageId && (
          <p id="photo-error" role="alert" className="mt-1 font-bold text-destructive">
            {errors.mainImageId.message}
          </p>
        )}
      </fieldset>

      <div className="grid gap-2">
        <label htmlFor="review" className="font-bold">
          Review <span className="text-sm font-normal">Optional</span>
        </label>
        <Textarea
          id="review"
          {...register("review")}
          disabled={isSaving}
          placeholder="How was the crunch? What about the sauce?"
          className="min-h-20 bg-card"
        />
      </div>

      <div className="grid gap-3">
        <p className="text-sm">
          Your score, photos and review will be public. Your profile name may appear with them.
        </p>
        {createWing.isError && (
          <p role="alert" className="font-bold text-destructive">
            Failed to add rating. Your entries are still here. Please try again.
          </p>
        )}
        <button type="submit" className="punch dice mx-1 disabled:opacity-60" disabled={isUploading || isSaving}>
          {isSaving ? "Submitting…" : "Submit public rating"}
        </button>
      </div>
    </form>
  );
};
