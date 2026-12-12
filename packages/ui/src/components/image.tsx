"use client";
import type { ReadonlyValue } from "@workspace/ui/lib/utils";
import type * as React from "react";
import type { ComponentPropsWithRef, SyntheticEvent } from "react";

import { BrokenCameraIcon } from "@workspace/icons/broken-camera-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

type ImageProps = Omit<ComponentPropsWithRef<"img">, "alt" | "className"> & {
  readonly alt: string;
  readonly className?: string;
  readonly imageClassName?: string;
};

function Image<InputProps extends ImageProps>(input: ReadonlyValue<InputProps>): React.JSX.Element {
  const { alt, className, imageClassName, onError, onLoad, src, ...props }: ImageProps = input;
  const [failedSource, setFailedSource] = useState<string>();
  const [loadedSource, setLoadedSource] = useState<string>();
  const source = typeof src === "string" ? src : undefined;
  const status = failedSource === source ? "error" : loadedSource === source ? "loaded" : "loading";

  function handleError<EventType extends SyntheticEvent<HTMLImageElement>>(
    event: Readonly<EventType>,
  ) {
    setFailedSource(source);
    onError?.(event);
  }

  function handleLoad<EventType extends SyntheticEvent<HTMLImageElement>>(
    event: Readonly<EventType>,
  ) {
    setLoadedSource(source);
    onLoad?.(event);
  }

  return (
    <span
      data-slot="image"
      data-state={status}
      aria-busy={status === "loading"}
      className={cn("relative block overflow-hidden bg-muted", className)}
    >
      <picture className="contents">
        <img
          alt={status === "error" ? "" : alt}
          src={src}
          onError={handleError}
          onLoad={handleLoad}
          className={cn(
            "size-full object-cover transition-opacity duration-200",
            status === "loaded" ? "opacity-100" : "opacity-0",
            imageClassName,
          )}
          {...props}
        />
      </picture>
      {status === "loading" ? (
        <span
          data-slot="image-loading"
          aria-hidden="true"
          className="absolute inset-0 animate-shimmer bg-[linear-gradient(100deg,transparent_20%,color-mix(in_oklab,var(--color-foreground)_8%,transparent)_50%,transparent_80%)] bg-size-[200%_100%] motion-reduce:animate-none"
        />
      ) : null}
      {status === "error" ? (
        <span
          data-slot="image-error"
          role={alt ? "img" : undefined}
          aria-label={alt || undefined}
          aria-hidden={alt ? undefined : true}
          className="absolute inset-0 flex items-center justify-center bg-muted text-muted-foreground"
        >
          <BrokenCameraIcon className="size-8" />
        </span>
      ) : null}
    </span>
  );
}

export { Image };
