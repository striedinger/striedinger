"use client";

import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

interface IosRevealTransitionProps {
  children: ReactNode;
  className?: string;
}

export function IosRevealTransition({ children, className }: IosRevealTransitionProps) {
  const [hasRevealed, setHasRevealed] = useState(false);

  return (
    <div
      className={cn(
        className,
        !hasRevealed && "animate-in duration-300 ease-out fade-in motion-reduce:animate-none",
      )}
      onAnimationEnd={function finishReveal(event) {
        if (event.target === event.currentTarget) setHasRevealed(true);
      }}
    >
      {children}
    </div>
  );
}
