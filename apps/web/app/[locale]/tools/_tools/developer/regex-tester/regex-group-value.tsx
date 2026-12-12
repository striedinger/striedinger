import type * as React from "react";
interface RegexGroupValueProps {
  readonly unmatchedLabel: string;
  readonly value: string | null;
}

export function RegexGroupValue({
  unmatchedLabel,
  value,
}: RegexGroupValueProps): React.JSX.Element {
  if (value === null) return <span className="text-ios-tertiary-label">{unmatchedLabel}</span>;
  return <span className="font-mono text-ios-label">{value === "" ? "∅" : value}</span>;
}
