"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { hasText } from "../../../lib/values";
import { PodcastArtwork } from "./podcast-artwork";
import { useArtworkColor } from "./use-artwork-color";

interface PodcastHeroProps {
  readonly artworkUrl: string;
  readonly children: ReactNode;
}

export function PodcastHero<Props extends PodcastHeroProps>({
  artworkUrl,
  children,
}: Readonly<Props>): React.JSX.Element {
  const artworkColor = useArtworkColor(artworkUrl);

  return (
    <div
      className="-mt-[calc(3.5rem+env(safe-area-inset-top))] flex flex-col items-center gap-4 bg-ios-gray4-dark px-6 pt-safe-plus-20 pb-6 text-center text-white transition-[background-color] duration-500 motion-reduce:transition-none"
      style={hasText(artworkColor) ? { backgroundColor: artworkColor } : undefined}
    >
      <PodcastArtwork
        src={artworkUrl}
        sizes="(min-width: 768px) 240px, 200px"
        loadsEagerly
        className="w-50 rounded-xl shadow-ios-overlay md:w-60"
      />
      {children}
    </div>
  );
}
