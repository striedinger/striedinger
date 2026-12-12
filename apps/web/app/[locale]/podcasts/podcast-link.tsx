"use client";

import type { ComponentPropsWithRef } from "react";

import { useRouter } from "next/navigation";
import { useRef } from "react";

import type { Podcast, PodcastQueueItem } from "./types";

import { IosLink } from "../../../components/ios/ios-link";
import { rememberEpisode, rememberPodcast } from "./podcast-catalog";
import { getEpisodeHref, getShowHref } from "./podcast-route";

type PodcastLinkProps = Omit<ComponentPropsWithRef<typeof IosLink>, "href"> &
  ({ item: PodcastQueueItem; podcast?: never } | { item?: never; podcast: Podcast });

type RouterPrefetchOptions = Parameters<ReturnType<typeof useRouter>["prefetch"]>[1];

const fullPrefetch = { kind: "full" } as RouterPrefetchOptions;

export function PodcastLink({ item, onClick, podcast, ...props }: PodcastLinkProps) {
  const router = useRouter();
  const hasPrefetchedRef = useRef(false);
  const href = item ? getEpisodeHref(item) : getShowHref(podcast);

  function prefetchDestination() {
    if (hasPrefetchedRef.current) return;
    hasPrefetchedRef.current = true;
    router.prefetch(href, fullPrefetch);
  }

  return (
    <IosLink
      {...props}
      href={href}
      prefetch={false}
      onPointerEnter={prefetchDestination}
      onTouchStart={prefetchDestination}
      onFocus={prefetchDestination}
      onClick={function rememberDestination(event) {
        if (item) rememberEpisode(item);
        else rememberPodcast(podcast);
        onClick?.(event);
      }}
    />
  );
}
