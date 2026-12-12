"use client";
import type * as React from "react";

import type { IosMenuAction, IosMenuTrigger } from "../../../components/ios/ios-menu";
import type { ReadonlyValue } from "../../../lib/values";
import type { PodcastQueueItem } from "./types";

import { IosMenu } from "../../../components/ios/ios-menu";
import { useEpisodeMenuSections } from "./use-episode-menu-sections";

interface EpisodeMenuProps {
  readonly extraActions?: readonly IosMenuAction[];
  readonly item: PodcastQueueItem;
  readonly showsGoToShow?: boolean;
  readonly trigger: IosMenuTrigger;
}

export function EpisodeMenu<InputProps extends EpisodeMenuProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { trigger, ...options }: EpisodeMenuProps = input;
  return <IosMenu trigger={trigger} sections={useEpisodeMenuSections(options)} />;
}
