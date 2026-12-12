import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

interface StatTileProps {
  readonly label: string;
  readonly value: string;
}

export function StatTile({ label, value }: StatTileProps): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-ios-xl bg-ios-grouped-cell px-4 py-3">
      <Text as="span" className="truncate text-ios-title2 font-bold text-ios-label tabular-nums">
        {value}
      </Text>
      <Text as="span" className="truncate text-ios-footnote text-ios-secondary-label">
        {label}
      </Text>
    </div>
  );
}
