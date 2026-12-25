"use client";
import type * as React from "react";

import type { CanvasSnapshot } from "./shared-stroke";
import type { CanvasLabels } from "./types";

import { IosAppSwitcherButton } from "../../../components/ios/ios-app-switcher-button";
import { useIsHydrated } from "../../../components/use-is-hydrated";
import { CanvasStage } from "./canvas-stage";

interface CanvasToolProps {
  readonly labels: CanvasLabels;
  readonly snapshotPromise: Promise<CanvasSnapshot | null>;
}

export function CanvasTool({ labels, snapshotPromise }: CanvasToolProps): React.JSX.Element {
  const isHydrated = useIsHydrated();

  return (
    <div className="relative size-full overflow-hidden bg-ios-grouped-background">
      {isHydrated ? <CanvasStage labels={labels} snapshotPromise={snapshotPromise} /> : null}
      <div className="absolute top-0 left-4 z-10 pt-safe-plus-3">
        <IosAppSwitcherButton />
      </div>
    </div>
  );
}
