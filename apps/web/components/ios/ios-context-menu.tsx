"use client";
import type * as React from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { Suspense, useEffect, useRef, useState } from "react";

import type { IosMenuSection, IosMenuVirtualAnchor } from "./ios-menu-types";

import { IosMenuPopup, preloadIosMenu } from "./ios-menu";

interface IosContextMenuProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly sections: readonly IosMenuSection[];
  readonly style?: CSSProperties | undefined;
}

interface PressState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly timeout: number;
}

const longPressMilliseconds = 480;
const moveTolerance = 10;

function createPointAnchor(x: number, y: number): IosMenuVirtualAnchor {
  return {
    getBoundingClientRect() {
      return new DOMRect(x, y, 0, 0);
    },
  };
}

export function IosContextMenu<Props extends IosContextMenuProps>({
  children,
  className,
  sections,
  style,
}: Readonly<Props>): React.JSX.Element {
  const pressRef = useRef<PressState | null>(null);
  const suppressClickRef = useRef(false);
  const [anchor, setAnchor] = useState<IosMenuVirtualAnchor | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(function closeWhenHidden() {
    const pressState = pressRef;
    return function clearPendingPress() {
      const press = pressState.current;
      if (press) window.clearTimeout(press.timeout);
      pressState.current = null;
      setIsOpen(false);
    };
  }, []);

  function openAt(x: number, y: number) {
    setAnchor(createPointAnchor(x, y));
    setIsOpen(true);
  }

  function cancelPress() {
    const press = pressRef.current;
    if (press) window.clearTimeout(press.timeout);
    pressRef.current = null;
  }

  function startPress<EventType extends PointerEvent<HTMLDivElement>>(event: Readonly<EventType>) {
    suppressClickRef.current = false;
    if (event.pointerType === "mouse" || event.button !== 0) return;
    preloadIosMenu();
    const { clientX, clientY, pointerId } = event;
    cancelPress();
    pressRef.current = {
      pointerId,
      startX: clientX,
      startY: clientY,
      timeout: window.setTimeout(function openFromLongPress() {
        pressRef.current = null;
        suppressClickRef.current = true;
        if ("vibrate" in navigator) navigator.vibrate(10);
        openAt(clientX, clientY);
      }, longPressMilliseconds),
    };
  }

  function trackPress<EventType extends PointerEvent<HTMLDivElement>>(event: Readonly<EventType>) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;
    if (
      Math.abs(event.clientX - press.startX) > moveTolerance ||
      Math.abs(event.clientY - press.startY) > moveTolerance
    ) {
      cancelPress();
    }
  }

  function openFromKeyboard<EventType extends KeyboardEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    openAt(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
  }

  return (
    <div
      role="presentation"
      data-open={isOpen || undefined}
      style={style}
      className={cn(
        "transition-transform duration-300 ease-ios-bounce select-none [-webkit-touch-callout:none] data-open:scale-[0.97] motion-reduce:transition-none",
        className,
      )}
      onPointerDown={startPress}
      onPointerMove={trackPress}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onKeyDown={openFromKeyboard}
      onContextMenu={function openFromSecondaryClick<
        EventType extends React.MouseEvent<HTMLDivElement>,
      >(event: Readonly<EventType>) {
        event.preventDefault();
        if (isOpen || suppressClickRef.current) return;
        openAt(event.clientX, event.clientY);
      }}
      onClickCapture={function suppressClickAfterLongPress<
        EventType extends React.MouseEvent<HTMLDivElement>,
      >(event: Readonly<EventType>) {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }}
    >
      {children}
      {anchor ? (
        <Suspense fallback={null}>
          <IosMenuPopup
            open={isOpen}
            onOpenChange={function updateOpen(nextOpen) {
              setIsOpen(nextOpen);
            }}
            anchor={anchor}
            finalFocus={false}
            sections={sections}
            align="start"
            side="bottom"
          />
        </Suspense>
      ) : null}
    </div>
  );
}
