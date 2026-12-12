"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import Image from "next/image";
import { useState } from "react";

interface PodcastArtworkProps {
  readonly alt?: string;
  readonly className?: string;
  readonly loadsEagerly?: boolean | undefined;
  readonly sizes: string;
  readonly src: string;
}

export function PodcastArtwork({
  alt = "",
  className,
  loadsEagerly = false,
  sizes,
  src,
}: PodcastArtworkProps): React.JSX.Element {
  const [loadedSource, setLoadedSource] = useState<string | null>(null);
  const isLoaded = loadsEagerly || loadedSource === src;

  return (
    <span
      className={cn(
        "relative block aspect-square shrink-0 overflow-hidden rounded-lg bg-ios-tertiary-fill after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border-[0.5px] after:border-black/10 dark:after:border-white/10",
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        quality={75}
        loading={loadsEagerly ? "eager" : "lazy"}
        fetchPriority={loadsEagerly ? "high" : "auto"}
        className={cn(
          "object-cover transition-opacity duration-300 motion-reduce:transition-none",
          isLoaded ? "opacity-100" : "opacity-0",
        )}
        onLoad={function revealArtwork() {
          setLoadedSource(src);
        }}
      />
    </span>
  );
}
