"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import type { OnDeviceAiLabels } from "../../../components/ios/ios-intelligence-card";
import type { PodcastMessages } from "./types";

import { IosNavigationProvider } from "../../../components/ios/ios-navigation-provider";
import { getPodcastPathDepth, getPodcastPathScope } from "./podcast-route";
import { PodcastsChrome } from "./podcasts-chrome";

interface PodcastsShellProps {
  readonly aiLabels: OnDeviceAiLabels;
  readonly children: ReactNode;
  readonly locale: string;
  readonly messages: PodcastMessages;
}

export function PodcastsShell<Props extends PodcastsShellProps>({
  aiLabels,
  children,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  return (
    <IosNavigationProvider getDepth={getPodcastPathDepth} getScope={getPodcastPathScope}>
      <PodcastsChrome aiLabels={aiLabels} locale={locale} messages={messages}>
        {children}
      </PodcastsChrome>
    </IosNavigationProvider>
  );
}
