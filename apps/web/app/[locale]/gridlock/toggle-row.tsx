import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface ToggleRowProps {
  readonly checked: boolean;
  readonly label: string;
  readonly onToggle: () => void;
  readonly tone: "dark" | "light";
}

export function ToggleRow({ checked, label, onToggle, tone }: ToggleRowProps): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={cn(
        "flex h-11 items-center justify-between gap-3 rounded-ios-md px-4 text-ios-body outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
        tone === "dark" ? "bg-white/10 text-white" : "bg-ios-tertiary-fill text-ios-label",
      )}
    >
      {label}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none",
          checked ? "bg-ios-green" : tone === "dark" ? "bg-white/20" : "bg-ios-fill",
        )}
      >
        <span
          className={cn(
            "size-6 rounded-full bg-white shadow-ios-raised transition-transform motion-reduce:transition-none",
            checked && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}
