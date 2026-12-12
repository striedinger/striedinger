import { cn } from "@workspace/ui/lib/utils";

interface ImageThumbnailProps {
  alt: string;
  className?: string;
  src: string;
}

export function ImageThumbnail({ alt, className, src }: ImageThumbnailProps) {
  return (
    // oxlint-disable-next-line nextjs/no-img-element
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn("size-10 shrink-0 rounded-ios-sm bg-ios-fill object-cover", className)}
    />
  );
}
