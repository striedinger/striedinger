"use client";

import { createContext, use } from "react";

import type { OnDeviceAiLabels } from "../../../components/ios/ios-intelligence-card";
import type { Podcast, PodcastMessages, PodcastQueueItem } from "./types";

export interface PodcastsContextValue {
  readonly aiLabels: OnDeviceAiLabels;
  readonly goToShow: (item: PodcastQueueItem) => void;
  readonly locale: string;
  readonly messages: PodcastMessages;
  readonly now: number;
  readonly shareEpisode: (item: PodcastQueueItem) => void;
  readonly shareShow: (podcast: Podcast) => void;
}

export interface PodcastsSearchContextValue {
  readonly inputValue: string;
  readonly searchNow: (query: string) => void;
}

export const PodcastsContext = createContext<PodcastsContextValue | null>(null);
export const PodcastsSearchContext = createContext<PodcastsSearchContextValue | null>(null);

export function usePodcasts() {
  const value = use(PodcastsContext);
  if (!value) throw new Error("usePodcasts must be used inside the Podcasts layout.");
  return value;
}

export function usePodcastsSearch() {
  const value = use(PodcastsSearchContext);
  if (!value) throw new Error("usePodcastsSearch must be used inside the Podcasts layout.");
  return value;
}
