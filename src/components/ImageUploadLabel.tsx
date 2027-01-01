import Image, { type StaticImageData } from "next/image";

export const ImageUploadLabel = ({
  image,
  type,
  required,
}: {
  image: StaticImageData;
  type: string;
  required: boolean;
}) => (
  <span className="flex flex-col items-center gap-1 rounded-lg border-2 bg-card p-2 hover:bg-accent">
    <Image
      src={image}
      unoptimized
      className="aspect-square w-full max-w-28 object-contain"
      alt=""
    />
    <span className="font-bold">+ {type}<span className="sr-only"> photo</span></span>
    <span className="text-xs">{required ? "Required" : "Optional"}</span>
  </span>
);
