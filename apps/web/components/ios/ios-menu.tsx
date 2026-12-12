"use client";
import type * as React from "react";
import type { MouseEvent, ReactElement } from "react";

import { cloneElement, lazy, Suspense, useRef, useState } from "react";

import type { IosMenuSection } from "./ios-menu-types";

import { useHasOpened } from "../use-has-opened";

export type { IosMenuAction, IosMenuSection } from "./ios-menu-types";

function loadMenuPopup() {
  return import("./ios-menu-popup");
}

export const IosMenuPopup = lazy(async function importMenuPopup() {
  const loaded = await loadMenuPopup();
  return { default: loaded.IosMenuPopup };
});

export function preloadIosMenu() {
  void loadMenuPopup();
}

export type IosMenuTrigger = IosMenuProps["trigger"];

interface IosMenuProps {
  readonly align?: "start" | "center" | "end";
  readonly sections: readonly IosMenuSection[];
  readonly side?: "top" | "bottom";
  readonly trigger: ReactElement<{
    readonly onClick?: <InputEvent extends MouseEvent<HTMLElement>>(
      event: Readonly<InputEvent>,
    ) => void;
    readonly onFocus?: () => void;
    readonly onPointerEnter?: () => void;
    readonly onTouchStart?: () => void;
  }>;
}

const reopenGuardMilliseconds = 250;

export function IosMenu<Props extends IosMenuProps>({
  align = "end",
  sections,
  side = "bottom",
  trigger,
}: Readonly<Props>): React.JSX.Element {
  const triggerRef = useRef<HTMLElement>(null);
  const closedAtRef = useRef(0);
  const [isOpen, setIsOpen] = useState(false);
  const hasOpened = useHasOpened(isOpen);

  function updateOpen(nextOpen: boolean, timeStamp: number) {
    if (!nextOpen) closedAtRef.current = timeStamp;
    setIsOpen(nextOpen);
  }

  return (
    <>
      {cloneElement(trigger, {
        ref: triggerRef,
        "aria-haspopup": "menu",
        "aria-expanded": isOpen,
        onPointerEnter: function preloadOnHover() {
          trigger.props.onPointerEnter?.();
          preloadIosMenu();
        },
        onTouchStart: function preloadOnTouch() {
          trigger.props.onTouchStart?.();
          preloadIosMenu();
        },
        onFocus: function preloadOnFocus() {
          trigger.props.onFocus?.();
          preloadIosMenu();
        },
        onClick: function toggleMenu<EventType extends MouseEvent<HTMLElement>>(
          event: Readonly<EventType>,
        ) {
          trigger.props.onClick?.(event);
          if (event.timeStamp - closedAtRef.current < reopenGuardMilliseconds) return;
          updateOpen(!isOpen, event.timeStamp);
        },
      } as Record<string, unknown>)}
      {hasOpened ? (
        <Suspense fallback={null}>
          <IosMenuPopup
            open={isOpen}
            onOpenChange={updateOpen}
            anchor={triggerRef}
            finalFocus={triggerRef}
            sections={sections}
            align={align}
            side={side}
          />
        </Suspense>
      ) : null}
    </>
  );
}
