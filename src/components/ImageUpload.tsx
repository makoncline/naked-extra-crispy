import React from "react";
import Image from "next/image";
import ReactCrop, {
  type PercentCrop,
  convertToPixelCrop,
  centerCrop,
  makeAspectCrop,
} from "react-image-crop";
import { siteConfig } from "../siteConfig";
import { Loading } from "./Loading";
import { env } from "../env/client.mjs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type ImageUploadProps = {
  children: React.ReactNode;
  id: string;
  onChange: (publicId: string) => void;
  setUploading: (uploading: boolean) => void;
};

const readError = "We couldn’t read this photo. Choose a JPG, PNG or WebP image.";
const maxImageSize = 1600;
const jpegQuality = 0.95;

const getInitialCrop = (
  naturalWidth: number,
  naturalHeight: number
): PercentCrop =>
  centerCrop(
    makeAspectCrop(
      {
        unit: "%",
        width: 90,
      },
      1,
      naturalWidth,
      naturalHeight
    ),
    naturalWidth,
    naturalHeight
  );

const getCroppedBlob = async (
  image: HTMLImageElement,
  crop: PercentCrop
): Promise<Blob> => {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Missing 2D context");
  }

  const { x, y, width, height } = convertToPixelCrop(
    crop,
    image.naturalWidth,
    image.naturalHeight
  );
  const outputSize = Math.max(
    1,
    Math.min(maxImageSize, Math.floor(width), Math.floor(height))
  );
  canvas.width = outputSize;
  canvas.height = outputSize;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  context.drawImage(
    image,
    x,
    y,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height
  );

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Canvas output is empty"));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      jpegQuality
    );
  });
};

const useObjectUrlCleanup = (url: string | null) => {
  React.useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );
};

const uploadToCloudinary = (
  file: File,
  signal: AbortSignal,
  onProgress: (progress: number) => void
) =>
  new Promise<string>((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET);

    const request = new XMLHttpRequest();
    request.open(
      "POST",
      `https://api.cloudinary.com/v1_1/${siteConfig.cloudinaryCloudName}/image/upload`
    );
    request.timeout = 60_000;
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.onabort = () => reject(signal.reason);
    request.ontimeout = () => reject(new Error("The upload timed out."));
    request.onerror = () => reject(new Error("The connection to Cloudinary failed."));
    request.upload.onprogress = (event) => {
      if (!signal.aborted && event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        try {
          const data = JSON.parse(request.responseText);
          if (typeof data?.public_id === "string" && data.public_id.trim()) {
            resolve(data.public_id.trim());
            return;
          }
        } catch {
          // An intermediary can return HTML instead of the upload response.
        }
      }
      const status = [request.status, request.statusText].filter(Boolean).join(" ");
      reject(new Error(`Cloudinary response (${status}):\n${request.responseText.trim() || "No response body"}`));
    };
    request.send(formData);
  });

export const ImageUpload = ({ children, id, onChange, setUploading }: ImageUploadProps) => {
  const [source, setSource] = React.useState<{ url: string; name: string } | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [crop, setCrop] = React.useState<PercentCrop>();
  const [aspect, setAspect] = React.useState(1);
  const [error, setError] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<number | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const imageRef = React.useRef<HTMLImageElement>(null);
  const actionRef = React.useRef<HTMLButtonElement>(null);
  const activeUpload = React.useRef<AbortController | null>(null);
  const isUploading = progress !== null;
  const unreadable = Boolean(error && !crop);

  useObjectUrlCleanup(source?.url ?? null);
  useObjectUrlCleanup(preview);
  React.useEffect(() => () => activeUpload.current?.abort(), []);

  const close = () => {
    activeUpload.current?.abort();
    activeUpload.current = null;
    setUploading(false);
    setProgress(null);
    setSource(null);
    setError(null);
    setCrop(undefined);
  };

  const upload = async () => {
    if (activeUpload.current || !source || !crop || !imageRef.current) return;
    const controller = new AbortController();
    activeUpload.current = controller;
    const { signal } = controller;
    setError(null);
    setProgress(0);
    setUploading(true);
    try {
      const blob = await getCroppedBlob(imageRef.current, crop);
      if (signal.aborted) return;
      const name = source.name.replace(/\.[^.]+$/, "") || "upload";
      const file = new File([blob], `${name}.jpg`, { type: "image/jpeg" });
      const publicId = await uploadToCloudinary(file, signal, setProgress);
      if (signal.aborted) return;
      setPreview(URL.createObjectURL(file));
      onChange(publicId);
      setSource(null);
      setCrop(undefined);
    } catch (cause) {
      if (!signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Upload failed.");
      }
    } finally {
      if (!signal.aborted) {
        activeUpload.current = null;
        setProgress(null);
        setUploading(false);
      }
    }
  };

  return (
    <div className="grid min-w-0 gap-1">
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          event.currentTarget.value = "";
          setError(null);
          setCrop(undefined);
          setSource({ url: URL.createObjectURL(file), name: file.name });
        }}
      />
      {preview ? (
        <>
          <Image
            src={preview}
            width={300}
            height={300}
            alt={`${id} wing image`}
            className="aspect-square w-full rounded-lg border-2"
            unoptimized
          />
          <Button
            ref={actionRef}
            type="button"
            variant="outline"
            className="min-h-10 px-1"
            aria-label={`Remove ${id} photo`}
            onClick={() => {
              onChange("");
              setPreview(null);
              requestAnimationFrame(() => actionRef.current?.focus());
            }}
          >
            Remove
          </Button>
        </>
      ) : (
        <button
          ref={actionRef}
          type="button"
          className="rounded-lg"
          onClick={() => inputRef.current?.click()}
        >
          {children}
        </button>
      )}

      <Dialog open={Boolean(source)} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-3 overflow-y-auto p-4"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            actionRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Upload Preview</DialogTitle>
            <DialogDescription className="sr-only">
              Move or resize the square to crop your {id} photo.
            </DialogDescription>
          </DialogHeader>
          {source && !unreadable && (
            <div className="relative flex min-w-0 justify-center">
              {!crop && <Loading />}
              <ReactCrop
                crop={crop}
                onChange={(_, nextCrop) => setCrop(nextCrop)}
                aspect={1}
                disabled={isUploading}
                keepSelection
                minWidth={40}
                minHeight={40}
                style={{
                  width: `calc(min(52dvh, 32rem) * ${aspect})`,
                  display: crop ? "inline-block" : "none",
                }}
              >
                <Image
                  key={source.url}
                  ref={imageRef}
                  src={source.url}
                  alt="Crop preview"
                  width={maxImageSize}
                  height={maxImageSize}
                  className="block h-auto w-full"
                  unoptimized
                  loading="eager"
                  onLoad={({ currentTarget }) => {
                    const { naturalWidth, naturalHeight } = currentTarget;
                    if (!naturalWidth || !naturalHeight) {
                      setError(readError);
                      return;
                    }
                    setAspect(naturalWidth / naturalHeight);
                    setCrop(getInitialCrop(naturalWidth, naturalHeight));
                  }}
                  onError={() => setError(readError)}
                />
              </ReactCrop>
              {isUploading && (
                <div className="absolute inset-0 grid place-items-center bg-background/70 p-2">
                  <div className="grid w-full max-w-xs gap-3">
                    <progress aria-label="Upload progress" className="h-2 w-full" max={100} value={progress} />
                    <p className="text-center text-sm font-medium">Uploading {progress}%</p>
                  </div>
                </div>
              )}
            </div>
          )}
          {error && (
            <div className="grid gap-1 text-sm">
              <p role="alert" className="font-bold text-destructive">
                {unreadable ? error : "The upload failed. Check your connection and try again."}
              </p>
              {!unreadable && (
                <details>
                  <summary className="cursor-pointer underline">Upload details</summary>
                  <p className="max-h-24 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</p>
                </details>
              )}
            </div>
          )}
          <DialogFooter className="sticky bottom-0 flex-row flex-wrap justify-center bg-background sm:justify-center">
            <Button type="button" variant="outline" onClick={close}>Cancel</Button>
            {unreadable ? (
              <Button type="button" className="px-2" onClick={() => inputRef.current?.click()}>
                Choose another photo
              </Button>
            ) : (
              <Button type="button" disabled={!crop || isUploading} onClick={() => void upload()}>
                {isUploading ? (
                  <span aria-label="Uploading">
                    <Loading scale={0.5} />
                  </span>
                ) : error ? "Retry upload" : "Looks Good!"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
