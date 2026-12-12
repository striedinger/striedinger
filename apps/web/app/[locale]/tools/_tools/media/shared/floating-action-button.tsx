"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { iosGlassClassName } from "../../../../../../components/ios/ios-glass";

interface FloatingActionButtonProps {
  readonly secondary?: { readonly label: string; readonly onClick: () => void } | undefined;
  readonly disabled?: boolean;
  readonly label: string;
  readonly onClick: () => void;
}

export function FloatingActionButton({
  disabled = false,
  label,
  onClick,
  secondary,
}: FloatingActionButtonProps): React.JSX.Element {
  return (
    <IosFloatingActionBar className="gap-2">
      <button
        type="button"
        disabled={disabled}
        className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
        onClick={onClick}
      >
        {label}
      </button>
      {secondary ? (
        <button
          type="button"
          className={cn(
            iosGlassClassName,
            "pointer-events-auto flex h-12.5 shrink-0 items-center rounded-full px-5 text-ios-body font-semibold text-ios-red outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97]",
          )}
          onClick={secondary.onClick}
        >
          {secondary.label}
        </button>
      ) : null}
    </IosFloatingActionBar>
  );
}
