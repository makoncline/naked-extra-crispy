import Image, { StaticImageData } from "next/image";

export const ImageUploadLabel = ({
  image,
  type,
}: {
  image: StaticImageData;
  type: string;
}) => {
  return (
    <div className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 bg-card p-2 font-bold hover:bg-accent">
      <Image
        src={image}
        unoptimized
        className="aspect-square w-28 object-contain"
        alt=""
      />
      <span>+ {type}</span>
    </div>
  );
};
