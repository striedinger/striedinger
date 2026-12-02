/** An inset grouped list row with the hairline separator iOS draws under all but the last. */
export const toolRowClassName =
  "relative flex min-h-11 items-center justify-between gap-4 px-4 py-1.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator";

/** A borderless input that sits right-aligned in a list row, like a Settings value. */
export const toolRowInputClassName =
  "min-w-0 flex-1 bg-transparent text-right text-ios-body text-ios-secondary-label tabular-nums caret-ios-tint outline-none placeholder:text-ios-tertiary-label focus:text-ios-label";
