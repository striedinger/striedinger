"use client";
import type * as React from "react";

import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useOptimistic, useTransition, type ReactNode } from "react";

import { hasText } from "../../../lib/values";

interface NavigationState {
  readonly isNavigating: boolean;
  readonly pendingRoute: string | null | undefined;
}

interface NavigationActions {
  readonly navigateToLocation: (
    latitude: number,
    longitude: number,
    locationName: string,
    route: string | null,
  ) => void;
  readonly refresh: () => void;
}

interface MtaNavigationContextValue {
  readonly state: NavigationState;
  readonly actions: NavigationActions;
}

const initialRoute: string | null | undefined = undefined;
const MtaNavigationContext = createContext<MtaNavigationContextValue | null>(null);

function useNavigationValue(): MtaNavigationContextValue {
  const router = useRouter();
  const pathname = usePathname();
  const [isNavigating, startNavigation] = useTransition();
  const [pendingRoute, setPendingRoute] = useOptimistic<string | null | undefined>(initialRoute);
  return {
    actions: {
      navigateToLocation(
        latitude: number,
        longitude: number,
        locationName: string,
        route: string | null,
      ) {
        const parameters = new URLSearchParams({
          latitude: latitude.toFixed(6),
          location: locationName,
          longitude: longitude.toFixed(6),
        });
        if (hasText(route)) parameters.set("train", route);
        startNavigation(function loadServerArrivals() {
          setPendingRoute(route);
          router.push(`${pathname}?${parameters}`, { scroll: false });
        });
      },
      refresh() {
        startNavigation(function refreshServerData() {
          router.refresh();
        });
      },
    },
    state: { isNavigating, pendingRoute },
  };
}

export function MtaNavigationProvider<
  Props extends {
    readonly children: ReactNode;
  },
>({ children }: Readonly<Props>): React.JSX.Element {
  const value = useNavigationValue();
  return <MtaNavigationContext value={value}>{children}</MtaNavigationContext>;
}

export function useMtaNavigation(): MtaNavigationContextValue {
  const context = use(MtaNavigationContext);
  if (!context) throw new Error("useMtaNavigation must be used within MtaNavigationProvider");
  return context;
}
