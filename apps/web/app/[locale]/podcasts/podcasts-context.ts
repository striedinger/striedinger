"use client";

import { createContext, use } from "react";

import type { OnDeviceAiLabels } from "../../../components/ios/ios-intelligence-card";
import type { Podcast, PodcastMessages, PodcastQueueItem } from "./types";

export interface PodcastsContextValue {
  aiLabels: OnDeviceAiLabels;
  goToShow: (item: PodcastQueueItem) => void;
  locale: string;
  messages: PodcastMessages;
  now: number;
  shareEpisode: (item: PodcastQueueItem) => void;
  shareShow: (podcast: Podcast) => void;
}

export interface PodcastsSearchContextValue {
  inputValue: string;
  searchNow: (query: string) => void;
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
