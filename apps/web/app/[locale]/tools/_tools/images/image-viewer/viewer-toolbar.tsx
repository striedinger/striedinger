"use client";
import type * as React from "react";

import { ArrowUpDownIcon } from "@workspace/icons/arrow-up-down-icon";
import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { GoBackwardIcon } from "@workspace/icons/go-backward-icon";
import { GoForwardIcon } from "@workspace/icons/go-forward-icon";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ViewerIconButton } from "./viewer-icon-button";

interface ViewerToolbarLabels {
  readonly enterFullScreen: string;
  readonly exitFullScreen: string;
  readonly flipHorizontal: string;
  readonly flipVertical: string;
  readonly info: string;
  readonly next: string;
  readonly previous: string;
  readonly rotateLeft: string;
  readonly rotateRight: string;
  readonly shortcuts: string;
}

interface ViewerToolbarProps {
  readonly counter: string;
  readonly isFullScreen: boolean;
  readonly labels: ViewerToolbarLabels;
  readonly onFlip: (axis: "horizontal" | "vertical") => void;
  readonly onRotate: (direction: -1 | 1) => void;
  readonly onStep: (delta: -1 | 1) => void;
  readonly onToggleFullScreen: () => void;
  readonly onToggleInfo: () => void;
  readonly onToggleShortcuts: () => void;
  readonly showsInfo: boolean;
  readonly showsShortcuts: boolean;
}

export function ViewerToolbar({
  counter,
  isFullScreen,
  labels,
  onFlip,
  onRotate,
  onStep,
  onToggleFullScreen,
  onToggleInfo,
  onToggleShortcuts,
  showsInfo,
  showsShortcuts,
}: ViewerToolbarProps): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <ViewerIconButton
        label={labels.previous}
        onClick={function showPrevious() {
          onStep(-1);
        }}
      >
        <ChevronLeftIcon strokeWidth={2.6} />
      </ViewerIconButton>
      <span
        aria-live="polite"
        className="min-w-14 text-center text-ios-footnote text-ios-secondary-label tabular-nums"
      >
        {counter}
      </span>
      <ViewerIconButton
        label={labels.next}
        onClick={function showNext() {
          onStep(1);
        }}
      >
        <ChevronRightIcon strokeWidth={2.6} />
      </ViewerIconButton>
      <ViewerIconButton
        label={labels.rotateLeft}
        onClick={function rotateLeft() {
          onRotate(-1);
        }}
      >
        <GoBackwardIcon />
      </ViewerIconButton>
      <ViewerIconButton
        label={labels.rotateRight}
        onClick={function rotateRight() {
          onRotate(1);
        }}
      >
        <GoForwardIcon />
      </ViewerIconButton>
      <ViewerIconButton
        label={labels.flipHorizontal}
        onClick={function flipHorizontal() {
          onFlip("horizontal");
        }}
      >
        <ArrowUpDownIcon className="rotate-90" />
      </ViewerIconButton>
      <ViewerIconButton
        label={labels.flipVertical}
        onClick={function flipVertical() {
          onFlip("vertical");
        }}
      >
        <ArrowUpDownIcon />
      </ViewerIconButton>
      <button type="button" className={iosChipButtonClassName} onClick={onToggleFullScreen}>
        {isFullScreen ? labels.exitFullScreen : labels.enterFullScreen}
      </button>
      <button
        type="button"
        aria-pressed={showsInfo}
        className={iosChipButtonClassName}
        onClick={onToggleInfo}
      >
        {labels.info}
      </button>
      <button
        type="button"
        aria-pressed={showsShortcuts}
        className={iosChipButtonClassName}
        onClick={onToggleShortcuts}
      >
        {labels.shortcuts}
      </button>
    </div>
  );
}
