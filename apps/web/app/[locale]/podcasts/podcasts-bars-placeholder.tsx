import type * as React from "react";

import type { PodcastMessages } from "./types";

import { PodcastsTabBar } from "./podcasts-tab-bar";

interface PodcastsBarsPlaceholderProps {
  readonly messages: PodcastMessages;
}

function ignoreInput() {}

export function PodcastsBarsPlaceholder({
  messages,
}: PodcastsBarsPlaceholderProps): React.JSX.Element {
  return (
    <PodcastsTabBar
      activeTab={null}
      hasAccessory={false}
      isMinimized={false}
      previousTab="home"
      messages={messages}
      searchInput=""
      onSearchInputChange={ignoreInput}
      onSearchSubmit={ignoreInput}
      onSelectTab={ignoreInput}
    />
  );
}
