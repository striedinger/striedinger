import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { PainterIdentity } from "./painter-identity";
import type { CanvasLabels, Peer } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

const maximumDots = 4;

interface PresencePillProps {
  readonly identity: PainterIdentity;
  readonly labels: CanvasLabels;
  readonly peers: readonly Peer[];
}

export function PresencePill<InputProps extends PresencePillProps>({
  identity,
  labels,
  peers,
}: Readonly<InputProps>): React.JSX.Element {
  return (
    <div
      className={cn(
        "flex h-11 min-w-0 items-center gap-2 rounded-full px-4 text-ios-subheadline text-ios-label",
        iosGlassClassName,
      )}
    >
      <span
        className="size-3 shrink-0 rounded-full"
        style={{ backgroundColor: identity.color }}
        aria-hidden="true"
      />
      <span className="truncate font-semibold">{identity.name}</span>
      <span className="shrink-0 text-ios-secondary-label">{labels.you}</span>
      {peers.length > 0 ? (
        <span className="flex shrink-0 items-center gap-1.5 border-l border-ios-separator pl-2.5">
          <span className="flex -space-x-1" aria-hidden="true">
            {peers.slice(0, maximumDots).map(function renderDot(peer) {
              return (
                <span
                  key={peer.id}
                  className="size-3 rounded-full ring-1 ring-white"
                  style={{ backgroundColor: peer.identity.color }}
                />
              );
            })}
          </span>
          <span className="tabular-nums" aria-hidden="true">
            +{peers.length}
          </span>
        </span>
      ) : null}
      <output className="sr-only">
        {labels.otherPainters.replace("{count}", String(peers.length))}
      </output>
    </div>
  );
}
