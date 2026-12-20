import type * as React from "react";
import type { MouseEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

function preventContextMenu<Event extends MouseEvent<HTMLButtonElement>>(
  event: Readonly<Event>,
): void {
  event.preventDefault();
}

interface HoldButtonProps {
  readonly className: string;
  readonly label: string;
  readonly onHold: (held: boolean) => void;
}

export function HoldButton({ className, label, onHold }: HoldButtonProps): React.JSX.Element {
  const [held, setHeld] = useState(false);

  function update(next: boolean) {
    setHeld(next);
    onHold(next);
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={held}
      className={cn(
        "pointer-events-auto flex touch-none items-center justify-center rounded-full transition-transform duration-100 select-none motion-reduce:transition-none",
        className,
        held && "scale-92 brightness-110",
      )}
      onPointerDown={function press() {
        update(true);
      }}
      onPointerUp={function release() {
        update(false);
      }}
      onPointerCancel={function cancel() {
        update(false);
      }}
      onPointerLeave={function leave() {
        update(false);
      }}
      onContextMenu={preventContextMenu}
    >
      {label}
    </button>
  );
}
