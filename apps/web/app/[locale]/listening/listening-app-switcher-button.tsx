"use client";
import type * as React from "react";

import { useEffect, useSyncExternalStore } from "react";

import { IosAppSwitcherButton } from "../../../components/ios/ios-app-switcher-button";
import { useIosAppSwitcher } from "../../../components/ios/ios-app-switcher-context";

const idleFallbackDelayMs = 1_500;

export function ListeningAppSwitcherButton(): React.JSX.Element | null {
  const isTopLevel = useSyncExternalStore(subscribeToNothing, isTopLevelWindow, isNotKnownYet);
  const appSwitcher = useIosAppSwitcher();
  const prepareAppSwitcher = appSwitcher?.prepareAppSwitcher;

  useEffect(
    function prepareSheetWhenIdle(): (() => void) | undefined {
      if (!isTopLevel || !prepareAppSwitcher) return undefined;
      if (typeof window.requestIdleCallback === "function") {
        const idleCallback = window.requestIdleCallback(prepareAppSwitcher);
        return function cancelIdlePreparation() {
          window.cancelIdleCallback(idleCallback);
        };
      }
      const timeout = window.setTimeout(prepareAppSwitcher, idleFallbackDelayMs);
      return function cancelDelayedPreparation() {
        window.clearTimeout(timeout);
      };
    },
    [isTopLevel, prepareAppSwitcher],
  );

  return isTopLevel ? <IosAppSwitcherButton /> : null;
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function isTopLevelWindow() {
  return window.self === window.top;
}

function isNotKnownYet() {
  return false;
}
