"use client";
import type * as React from "react";

import { use } from "react";

import type { PodcastShow } from "./types";

import { PodcastShowPage } from "./podcast-show-page";
import { PodcastStackPlaceholder } from "./podcast-stack-placeholder";
import { usePodcasts } from "./podcasts-context";

interface PodcastStreamedShowProps {
  readonly show: Promise<PodcastShow | null>;
}

export function PodcastStreamedShow({ show }: PodcastStreamedShowProps): React.JSX.Element {
  const { messages } = usePodcasts();
  const resolvedShow = use(show);
  if (!resolvedShow) {
    return (
      <PodcastStackPlaceholder
        message={messages["Episodes are unavailable right now. Please try another show."]}
      />
    );
  }
  return <PodcastShowPage podcast={resolvedShow.podcast} show={show} />;
}
