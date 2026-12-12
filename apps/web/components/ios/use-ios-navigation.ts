"use client";

import { usePathname } from "next/navigation";
import {
  addTransitionType,
  startTransition,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { iosNavigationTypes, type IosNavigationDirection } from "./ios-navigation-transition";

interface RouteLocation {
  readonly pathname: string;
}

interface IosNavigationOptions<Route> {
  readonly createHref: (route: Route) => string;
  readonly getDepth: (route: Route) => number;
  readonly parseRoute: (location: RouteLocation) => Route;
  readonly shouldAnimate?: () => boolean;
}

export interface IosNavigateOptions {
  readonly direction?: IosNavigationDirection | "none";
  readonly history?: "push" | "replace" | "root";
}

interface NavigationState<Route> {
  readonly history: "none" | "push" | "replace" | "root";
  readonly route: Route;
}

const depthKey = "iosNavigationDepth";

function readHistoryDepth() {
  const state: unknown = window.history.state;
  if (typeof state !== "object" || state === null || !(depthKey in state)) return null;
  const depth = state[depthKey];
  return typeof depth === "number" && Number.isSafeInteger(depth) && depth >= 0 ? depth : null;
}

function alwaysAnimate() {
  return true;
}

function addIosNavigationType(direction: IosNavigationDirection) {
  addTransitionType(iosNavigationTypes[direction]);
}

export function useIosNavigation<Route>({
  createHref,
  getDepth,
  parseRoute,
  shouldAnimate = alwaysAnimate,
}: IosNavigationOptions<Route>) {
  const pathname = usePathname();
  const [navigation, setNavigation] = useState<NavigationState<Route>>(function readInitialRoute() {
    return { history: "none", route: parseRoute({ pathname }) };
  });
  const currentRouteRef = useRef(navigation.route);
  const historyDepthRef = useRef(0);
  const readHref = useEffectEvent(createHref);
  const readRoute = useEffectEvent(parseRoute);
  const readDepth = useEffectEvent(getDepth);
  const readShouldAnimate = useEffectEvent(shouldAnimate);

  useLayoutEffect(function rememberCurrentRoute() {
    currentRouteRef.current = navigation.route;
  });

  useEffect(
    function writeRouteToUrl() {
      if (navigation.history === "none") return;
      const href = readHref(navigation.route);
      if (href === `${window.location.pathname}${window.location.search}`) return;
      const depth = readHistoryDepth() ?? historyDepthRef.current;
      const nextDepth =
        navigation.history === "push" ? depth + 1 : navigation.history === "root" ? 0 : depth;
      historyDepthRef.current = nextDepth;
      if (navigation.history === "push") {
        window.history.pushState({ [depthKey]: nextDepth }, "", href);
      } else {
        window.history.replaceState({ [depthKey]: nextDepth }, "", href);
      }
    },
    [navigation],
  );

  useEffect(function followHistoryTraversal() {
    let pendingTimeout = 0;
    function showHistoryEntry(event: Readonly<PopStateEvent>) {
      const route = readRoute({ pathname: window.location.pathname });
      const isPop = readDepth(route) < readDepth(currentRouteRef.current);
      const shouldSlide = !event.hasUAVisualTransition && readShouldAnimate();
      historyDepthRef.current =
        readHistoryDepth() ??
        (isPop ? Math.max(0, historyDepthRef.current - 1) : historyDepthRef.current + 1);
      window.clearTimeout(pendingTimeout);
      pendingTimeout = window.setTimeout(function showRestoredScreen() {
        startTransition(function restoreScreen() {
          if (shouldSlide) addIosNavigationType(isPop ? "back" : "forward");
          setNavigation({ history: "none", route });
        });
      });
    }
    window.addEventListener("popstate", showHistoryEntry);
    return function stopFollowingHistoryTraversal() {
      window.clearTimeout(pendingTimeout);
      window.removeEventListener("popstate", showHistoryEntry);
    };
  }, []);

  function navigate(
    route: Route,
    { direction = "forward", history = "push" }: IosNavigateOptions = {},
  ) {
    startTransition(function showScreen() {
      if (direction !== "none" && shouldAnimate()) addIosNavigationType(direction);
      setNavigation({ history, route });
    });
  }

  function goBack(parentRoute: Route) {
    if ((readHistoryDepth() ?? historyDepthRef.current) > 0) {
      window.history.back();
      return;
    }
    navigate(parentRoute, { direction: "back", history: "replace" });
  }

  return { goBack, navigate, route: navigation.route };
}
