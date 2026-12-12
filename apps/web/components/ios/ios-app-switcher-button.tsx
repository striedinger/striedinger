"use client";
import type * as React from "react";

import { SquareGridIcon } from "@workspace/icons/square-grid-icon";

import { useIosAppSwitcher } from "./ios-app-switcher-context";
import { IosBarButton } from "./ios-bar-button";

export function IosAppSwitcherButton(): React.JSX.Element | null {
  const appSwitcher = useIosAppSwitcher();
  if (!appSwitcher) return null;

  return (
    <IosBarButton
      aria-label={appSwitcher.labels.open}
      aria-haspopup="dialog"
      onClick={appSwitcher.openAppSwitcher}
      onPointerEnter={appSwitcher.prepareAppSwitcher}
      onTouchStart={appSwitcher.prepareAppSwitcher}
      onFocus={appSwitcher.prepareAppSwitcher}
    >
      <SquareGridIcon />
    </IosBarButton>
  );
}
