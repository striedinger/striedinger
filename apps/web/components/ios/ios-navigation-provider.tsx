"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";

import { hasText } from "../../lib/values";
import { handleHistoryTraversal } from "./ios-history-traversal";
import {
  IosNavigationContext,
  type IosNavigateOptions,
  type IosRouter,
} from "./ios-navigation-context";
import { iosNavigationTypes, type IosNavigationDirection } from "./ios-navigation-transition";

interface IosNavigationProviderProps {
  readonly children: ReactNode;
  readonly getDepth: (pathname: string) => number;
  readonly getScope?: (pathname: string) => string | null;
  readonly shouldAnimate?: () => boolean;
}

interface HistoryRecord {
  entries: string[];
  index: number;
}

const routerStateKey = "__NA";

function readCurrentHref() {
  return `${window.location.pathname}${window.location.search}`;
}

function resolveHref(href: string) {
  const url = new URL(href, window.location.href);
  return `${url.pathname}${url.search}`;
}

function pathnameOf(href: string) {
  return new URL(href, window.location.origin).pathname;
}

function isRouterHistoryState(state: unknown) {
  return typeof state === "object" && state !== null && routerStateKey in state;
}

function alwaysAnimate() {
  return true;
}

function noScope() {
  return null;
}

export function IosNavigationProvider<Props extends IosNavigationProviderProps>({
  children,
  getDepth,
  getScope = noScope,
  shouldAnimate = alwaysAnimate,
}: Readonly<Props>): React.JSX.Element {
  const router = useRouter();
  const historyRef = useRef<HistoryRecord | null>(null);
  const readDepth = useEffectEvent(getDepth);
  const readScope = useEffectEvent(getScope);
  const readShouldAnimate = useEffectEvent(shouldAnimate);

  function readHistory(): HistoryRecord {
    historyRef.current ??= { entries: [readCurrentHref()], index: 0 };
    return historyRef.current;
  }

  function createNavigateOptions(direction: IosNavigationDirection | "none") {
    return direction !== "none" && shouldAnimate()
      ? { scroll: false, transitionTypes: [iosNavigationTypes[direction]] }
      : { scroll: false };
  }

  const iosRouter: IosRouter = {
    back(fallbackHref) {
      if (readHistory().index > 0) {
        window.history.back();
        return;
      }
      iosRouter.replace(fallbackHref, { direction: "back" });
    },
    push(href, { direction = "forward" }: IosNavigateOptions = {}) {
      const resolvedHref = resolveHref(href);
      if (resolvedHref === readCurrentHref()) return;
      const history = readHistory();
      history.entries = [...history.entries.slice(0, history.index + 1), resolvedHref];
      history.index += 1;
      router.push(href, createNavigateOptions(direction));
    },
    replace(href, { direction = "none" }: IosNavigateOptions = {}) {
      const resolvedHref = resolveHref(href);
      if (resolvedHref === readCurrentHref()) return;
      const history = readHistory();
      history.entries[history.index] = resolvedHref;
      router.replace(href, createNavigateOptions(direction));
    },
  };

  useEffect(
    function animateHistoryTraversal() {
      let pendingTimeout = 0;

      function readTraversalDirection(href: string): IosNavigationDirection | null {
        historyRef.current ??= { entries: [href], index: 0 };
        const history = historyRef.current;
        const previousHref = history.entries[history.index] ?? href;
        let direction: IosNavigationDirection;
        if (history.entries[history.index - 1] === href) {
          history.index -= 1;
          direction = "back";
        } else if (history.entries[history.index + 1] === href) {
          history.index += 1;
          direction = "forward";
        } else {
          history.entries = [href];
          history.index = 0;
          const depthChange = readDepth(pathnameOf(href)) - readDepth(pathnameOf(previousHref));
          return depthChange < 0 ? "back" : depthChange > 0 ? "forward" : null;
        }
        const previousScope = readScope(pathnameOf(previousHref));
        const nextScope = readScope(pathnameOf(href));
        return hasText(previousScope) && hasText(nextScope) && previousScope !== nextScope
          ? null
          : direction;
      }

      function replayTraversal(event: Readonly<PopStateEvent>) {
        const href = readCurrentHref();
        const direction = readTraversalDirection(href);
        const isRouterEntry = isRouterHistoryState(event.state);
        if (!direction || !isRouterEntry || event.hasUAVisualTransition || !readShouldAnimate()) {
          return;
        }
        event.stopImmediatePropagation();
        window.clearTimeout(pendingTimeout);
        pendingTimeout = window.setTimeout(function showRestoredScreen() {
          router.replace(href, {
            scroll: false,
            transitionTypes: [iosNavigationTypes[direction]],
          });
        });
      }

      const stopHandlingHistoryTraversal = handleHistoryTraversal(replayTraversal);
      return function stopAnimatingHistoryTraversal() {
        window.clearTimeout(pendingTimeout);
        stopHandlingHistoryTraversal();
      };
    },
    [router],
  );

  return <IosNavigationContext value={iosRouter}>{children}</IosNavigationContext>;
}
