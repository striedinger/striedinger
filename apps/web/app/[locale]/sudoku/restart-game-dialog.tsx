"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { useState } from "react";

import { IosAlert } from "../../../components/ios/ios-alert";

interface RestartGameDialogProps {
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly description: string;
  readonly onConfirm: () => void;
  readonly title: string;
  readonly triggerLabel: string;
}

export function RestartGameDialog({
  cancelLabel,
  confirmLabel,
  description,
  onConfirm,
  title,
  triggerLabel,
}: RestartGameDialogProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={triggerLabel}
        className="flex w-14 shrink-0 items-center justify-center rounded-ios-lg bg-ios-grouped-cell text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.94] active:bg-ios-grouped-cell-pressed motion-safe:transition-transform [&_svg]:size-5.5"
        onClick={function openRestartAlert() {
          setIsOpen(true);
        }}
      >
        <RefreshIcon />
      </button>
      <IosAlert
        open={isOpen}
        onOpenChange={setIsOpen}
        title={title}
        message={description}
        actions={[
          {
            label: cancelLabel,
            role: "cancel",
            onSelect: function cancelRestart() {
              setIsOpen(false);
            },
          },
          {
            label: confirmLabel,
            role: "destructive",
            onSelect: function confirmRestart() {
              setIsOpen(false);
              onConfirm();
            },
          },
        ]}
      />
    </>
  );
}
