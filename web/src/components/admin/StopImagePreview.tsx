"use client";

import { useState } from "react";
import Image from "next/image";
import { useWatch, type Control } from "react-hook-form";
import { ImageOff } from "lucide-react";
import type { StopFormValues } from "@/lib/admin/stop-form";
import { cn } from "@/lib/utils";

function previewableUrl(value: string): string | null {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? trimmed : null;
  } catch {
    return null;
  }
}

export function StopPhoto({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return (
      <div
        className={cn(
          "flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-5" aria-hidden="true" />
        No se pudo cargar la imagen.
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={640}
      height={360}
      unoptimized
      onError={() => setFailedSrc(src)}
      className={cn("aspect-video w-full rounded-lg border object-cover", className)}
    />
  );
}

export function StopImagePreview({
  control,
  className,
}: {
  control: Control<StopFormValues>;
  className?: string;
}) {
  const [imageUrl, name] = useWatch({ control, name: ["imageUrl", "name"] });
  const src = previewableUrl(imageUrl);
  if (!src) return null;
  return (
    <figure className={cn("flex flex-col gap-1.5", className)}>
      <StopPhoto
        src={src}
        alt={`Foto del paradero ${name.trim() || "nuevo"}`}
        className="max-h-56"
      />
      <figcaption className="text-xs text-muted-foreground">Vista previa de la imagen</figcaption>
    </figure>
  );
}
