"use client";

import { cn } from "@workspace/ui/lib/utils";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { iosGlassClassName } from "../../../../../../components/ios/ios-glass";

interface FloatingActionButtonProps {
  /** A secondary action beside the main one, such as Cancel while exporting. */
  secondary?: { label: string; onClick: () => void } | undefined;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}

/** The screen's primary action in the floating glass bar at the bottom. */
export function FloatingActionButton({
  disabled = false,
  label,
  onClick,
  secondary,
}: FloatingActionButtonProps) {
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
