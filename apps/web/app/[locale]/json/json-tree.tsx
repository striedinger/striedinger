import type * as React from "react";

import type { JsonValue } from "./types";

import { JsonTreeNode } from "./json-tree-node";

interface JsonTreeProps {
  readonly collapseLabel: string;
  readonly defaultExpanded: boolean;
  readonly expandLabel: string;
  readonly value: JsonValue;
}

export function JsonTree({
  collapseLabel,
  defaultExpanded,
  expandLabel,
  value,
}: Readonly<JsonTreeProps>): React.JSX.Element {
  return (
    <div className="min-w-max font-mono">
      <JsonTreeNode
        collapseLabel={collapseLabel}
        defaultExpanded={defaultExpanded}
        expandLabel={expandLabel}
        value={value}
      />
    </div>
  );
}
