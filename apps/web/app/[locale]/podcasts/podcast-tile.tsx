"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { Podcast } from "./types";

import { IosContextMenu } from "../../../components/ios/ios-context-menu";
import { PodcastArtwork } from "./podcast-artwork";
import { PodcastLink } from "./podcast-link";
import { usePodcastMenuSections } from "./use-podcast-menu-sections";

interface PodcastTileProps {
  readonly className?: string;
  readonly detail?: string;
  readonly podcast: Podcast;
  readonly loadsEagerly?: boolean;
  readonly sizes: string;
}

export function PodcastTile({
  className,
  detail,
  loadsEagerly,
  podcast,
  sizes,
}: PodcastTileProps): React.JSX.Element {
  const menuSections = usePodcastMenuSections(podcast);

  return (
    <IosContextMenu sections={menuSections} className="min-w-0">
      <PodcastLink
        podcast={podcast}
        className={cn("group flex min-w-0 flex-col gap-1.5 outline-none", className)}
      >
        <PodcastArtwork
          src={podcast.artworkUrl}
          sizes={sizes}
          loadsEagerly={loadsEagerly}
          className="w-full rounded-ios-md shadow-ios-raised transition-transform duration-150 group-focus-visible:ring-2 group-focus-visible:ring-ios-tint group-active:scale-[0.97] motion-reduce:transition-none"
        />
        <span className="flex min-w-0 flex-col">
          <Text
            as="span"
            numberOfLines={1}
            className="text-ios-subheadline font-medium text-ios-label"
          >
            {podcast.title}
          </Text>
          <Text as="span" numberOfLines={1} className="text-ios-footnote text-ios-secondary-label">
            {detail ?? podcast.author}
          </Text>
        </span>
      </PodcastLink>
    </IosContextMenu>
  );
}
