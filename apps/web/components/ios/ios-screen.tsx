"use client";

import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { IosScreenTransition } from "./ios-screen-transition";
import { useScreenScrollRestoration } from "./use-screen-scroll-restoration";

type IosScreenProps = ComponentPropsWithoutRef<"div">;

export function IosScreen({ className, ...props }: IosScreenProps) {
  const scrollerRef = useScreenScrollRestoration();

  return (
    <IosScreenTransition>
      <div
        ref={scrollerRef}
        data-ios-scroll
        className={cn(
          "absolute inset-0 flex flex-col overflow-y-auto overscroll-contain bg-ios-background",
          className,
        )}
        {...props}
      />
    </IosScreenTransition>
  );
}
