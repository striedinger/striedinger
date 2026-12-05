interface RegexGroupValueProps {
  unmatchedLabel: string;
  value: string | null;
}

export function RegexGroupValue({ unmatchedLabel, value }: RegexGroupValueProps) {
  if (value === null) return <span className="text-ios-tertiary-label">{unmatchedLabel}</span>;
  return <span className="font-mono text-ios-label">{value === "" ? "∅" : value}</span>;
}
