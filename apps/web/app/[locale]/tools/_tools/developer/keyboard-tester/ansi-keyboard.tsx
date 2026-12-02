import { cn } from "@workspace/ui/lib/utils";

import { ansiRows, getKeyWidth } from "./ansi-layout";

interface AnsiKeyboardProps {
  pressedCodes: readonly string[];
  seenCodes: readonly string[];
}

/** A US ANSI keyboard drawing that lights the keys held now and tints the keys pressed before. */
export function AnsiKeyboard({ pressedCodes, seenCodes }: AnsiKeyboardProps) {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-1 rounded-ios-xl bg-ios-grouped-cell p-2 sm:gap-1.5 sm:p-3"
    >
      {ansiRows.map(function renderRow(row) {
        return (
          <div key={row[0]?.code} className="flex gap-1 sm:gap-1.5">
            {row.map(function renderKey(key) {
              const isPressed = pressedCodes.includes(key.code);
              const wasSeen = seenCodes.includes(key.code);
              return (
                <span
                  key={key.code}
                  style={{ flexBasis: 0, flexGrow: getKeyWidth(key) }}
                  className={cn(
                    "flex h-7 min-w-0 items-center justify-center overflow-hidden rounded-ios-sm text-[0.625rem] font-medium transition-colors duration-75 motion-reduce:transition-none sm:h-10 sm:text-ios-caption1",
                    isPressed
                      ? "bg-ios-tint text-white"
                      : wasSeen
                        ? "bg-ios-tint/20 text-ios-label"
                        : "bg-ios-tertiary-fill text-ios-secondary-label",
                  )}
                >
                  {key.label}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
