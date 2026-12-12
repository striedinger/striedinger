"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

interface IosRevealTransitionProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function IosRevealTransition<Props extends IosRevealTransitionProps>({
  children,
  className,
}: Readonly<Props>): React.JSX.Element {
  const [hasRevealed, setHasRevealed] = useState(false);

  return (
    <div
      className={cn(
        className,
        !hasRevealed && "animate-in duration-300 ease-out fade-in motion-reduce:animate-none",
      )}
      onAnimationEnd={function finishReveal<EventType extends React.AnimationEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.target === event.currentTarget) setHasRevealed(true);
      }}
    >
      {children}
    </div>
  );
}
