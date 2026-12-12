import type { CSSProperties, ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { IosAppSwitcherButton } from "./ios-app-switcher-button";
import { IosNavigationBar } from "./ios-navigation-bar";
import { iosToolActionsSlot } from "./ios-tool-actions-slot";

interface IosToolScreenProps {
  background?: "grouped" | "plain";
  children: ReactNode;
  contentClassName?: string;
  contentWidth?: string | undefined;
  scrollClassName?: string;
  title: string;
  trailing?: ReactNode;
}

export function IosToolScreen({
  background = "grouped",
  children,
  contentClassName = "gap-6 px-4 pt-1",
  contentWidth = "42rem",
  scrollClassName = "pb-safe-min-6",
  title,
  trailing,
}: IosToolScreenProps) {
  return (
    <div
      data-ios-scroll
      className={cn(
        "flex size-full flex-col overflow-y-auto overscroll-contain",
        background === "plain"
          ? "bg-ios-background [--ios-bar-edge:var(--ios-background)]"
          : "bg-ios-grouped-background [--ios-bar-edge:var(--ios-grouped-background)]",
        scrollClassName,
      )}
      style={{ "--ios-content-width": contentWidth } as CSSProperties}
    >
      <IosNavigationBar
        title={title}
        leading={<IosAppSwitcherButton />}
        trailing={trailing ?? <span className="contents" {...{ [iosToolActionsSlot]: "" }} />}
      />
      <div
        className={cn("mx-auto flex w-full max-w-(--ios-content-width) flex-col", contentClassName)}
      >
        {children}
      </div>
    </div>
  );
}
