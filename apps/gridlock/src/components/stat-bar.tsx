import type * as React from "react";

interface StatBarProps {
  readonly label: string;
  readonly value: number;
}

export function StatBar({ label, value }: StatBarProps): React.JSX.Element {
  const percent = Math.round(Math.max(0.08, Math.min(1, value)) * 100);
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3 text-ios-footnote text-white/80">
      <span>{label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-white/15">
        <span className="block h-full rounded-full bg-ios-tint" style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}
