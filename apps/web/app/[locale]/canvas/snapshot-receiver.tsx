import type * as React from "react";

import { use, useEffect } from "react";

import type { CanvasSnapshot } from "./shared-stroke";

import { CanvasNotice } from "./canvas-notice";

interface SnapshotReceiverProps {
  readonly failureLabel: string;
  readonly onSnapshot: (snapshot: CanvasSnapshot) => void;
  readonly snapshotPromise: Promise<CanvasSnapshot | null>;
}

export function SnapshotReceiver({
  failureLabel,
  onSnapshot,
  snapshotPromise,
}: SnapshotReceiverProps): React.JSX.Element | null {
  const snapshot = use(snapshotPromise);

  useEffect(
    function deliverSnapshot() {
      if (snapshot) onSnapshot(snapshot);
    },
    [onSnapshot, snapshot],
  );

  return snapshot ? null : <CanvasNotice>{failureLabel}</CanvasNotice>;
}
