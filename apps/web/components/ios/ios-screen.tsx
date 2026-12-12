"use client";
import type * as React from "react";
import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ReadonlyValue } from "../../lib/values";

import { IosScreenTransition } from "./ios-screen-transition";
import { useScreenScrollRestoration } from "./use-screen-scroll-restoration";

type IosScreenProps = ComponentPropsWithoutRef<"div">;

export function IosScreen<InputProps extends IosScreenProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { className, ...props }: IosScreenProps = input;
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
