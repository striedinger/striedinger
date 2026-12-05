import { cn } from "@workspace/ui/lib/utils";

interface ImageThumbnailProps {
  alt: string;
  className?: string;
  /** An object URL of a local file. */
  src: string;
}

/** A small preview of a local image, cropped to fill its box. */
export function ImageThumbnail({ alt, className, src }: ImageThumbnailProps) {
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- Object URLs of local files cannot go through the Next.js image optimizer.
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn("size-10 shrink-0 rounded-ios-sm bg-ios-fill object-cover", className)}
    />
  );
}
