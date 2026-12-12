"use client";
import type * as React from "react";
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  PointerEvent as ReactPointerEvent,
} from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { IosSwipeActionButton, type IosSwipeAction } from "./ios-swipe-action-button";

interface IosSwipeActionsProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly leadingActions?: readonly IosSwipeAction[];
  readonly trailingActions?: readonly IosSwipeAction[];
}

type OpenSide = "leading" | "trailing" | null;

interface DragState {
  axis: "horizontal" | "vertical" | null;
  readonly pointerId: number;
  readonly startOffset: number;
  readonly startX: number;
  readonly startY: number;
}

const noActions: readonly IosSwipeAction[] = [];
const actionWidth = 74;
const axisLockDistance = 8;
const fullSwipeRatio = 0.62;
const focusableSelector = "button, [href], [tabindex]:not([tabindex='-1'])";
const settleTransition = "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)";

export function IosSwipeActions<Props extends IosSwipeActionsProps>({
  children,
  className,
  leadingActions = noActions,
  trailingActions = noActions,
}: Readonly<Props>): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const leadingPanelRef = useRef<HTMLDivElement>(null);
  const trailingPanelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const offsetRef = useRef(0);
  const suppressClickRef = useRef(false);
  const wheelTimeoutRef = useRef<number | null>(null);
  const focusRevealedActionRef = useRef(false);
  const keyboardOriginRef = useRef<HTMLElement | null>(null);
  const [openSide, setOpenSide] = useState<OpenSide>(null);
  const leadingWidth = leadingActions.length * actionWidth;
  const trailingWidth = trailingActions.length * actionWidth;

  function applyOffset(offset: number, animate: boolean) {
    offsetRef.current = offset;
    const content = contentRef.current;
    if (content) {
      content.style.transition = animate ? settleTransition : "none";
      content.style.transform = offset === 0 ? "" : `translate3d(${offset}px, 0, 0)`;
    }
    const leadingPanel = leadingPanelRef.current;
    if (leadingPanel) leadingPanel.style.width = `${Math.max(0, offset)}px`;
    const trailingPanel = trailingPanelRef.current;
    if (trailingPanel) trailingPanel.style.width = `${Math.max(0, -offset)}px`;
    for (const panel of [leadingPanel, trailingPanel]) {
      if (panel)
        panel.style.transition = animate ? "width 380ms cubic-bezier(0.32, 0.72, 0, 1)" : "none";
    }
  }

  function settle(side: OpenSide) {
    applyOffset(side === "leading" ? leadingWidth : side === "trailing" ? -trailingWidth : 0, true);
    setOpenSide(side);
  }

  function clampOffset(offset: number) {
    const maximum = leadingActions.length > 0 ? (containerRef.current?.offsetWidth ?? 0) : 0;
    const minimum = trailingActions.length > 0 ? -(containerRef.current?.offsetWidth ?? 0) : 0;
    return Math.min(maximum, Math.max(minimum, offset));
  }

  function releaseAt(offset: number) {
    const width = containerRef.current?.offsetWidth ?? 0;
    const fullSwipeLeading = leadingActions[0];
    const fullSwipeTrailing = trailingActions[0];
    if (fullSwipeLeading && offset > width * fullSwipeRatio) {
      settle(null);
      fullSwipeLeading.onSelect();
      return;
    }
    if (fullSwipeTrailing && offset < -width * fullSwipeRatio) {
      settle(null);
      fullSwipeTrailing.onSelect();
      return;
    }
    if (offset > leadingWidth / 2 && leadingActions.length > 0) settle("leading");
    else if (offset < -trailingWidth / 2 && trailingActions.length > 0) settle("trailing");
    else settle(null);
  }

  const closeFromOutside = useEffectEvent(function closeFromOutside() {
    settle(null);
  });

  useEffect(
    function closeWhenInteractingElsewhere(): (() => void) | undefined {
      if (!openSide) return undefined;
      function closeOnOutsidePointer<EventType extends PointerEvent>(event: Readonly<EventType>) {
        if (event.target instanceof Node && (containerRef.current?.contains(event.target) ?? false))
          return;
        closeFromOutside();
      }
      document.addEventListener("pointerdown", closeOnOutsidePointer, true);
      return function stopListeningForOutsidePointer() {
        document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
      };
    },
    [openSide],
  );

  useEffect(function cancelPendingWheelSettle() {
    return function clearWheelTimeout() {
      if (wheelTimeoutRef.current !== null) window.clearTimeout(wheelTimeoutRef.current);
    };
  }, []);

  useEffect(
    function focusActionRevealedFromKeyboard() {
      if (!focusRevealedActionRef.current || !openSide) return;
      focusRevealedActionRef.current = false;
      focusNearestAction(
        openSide === "leading" ? leadingPanelRef.current : trailingPanelRef.current,
      );
    },
    [openSide],
  );

  function revealFromKeyboard<OriginType extends HTMLElement>(
    side: "leading" | "trailing",
    origin: Readonly<OriginType>,
  ) {
    keyboardOriginRef.current = origin;
    if (openSide === side) {
      focusNearestAction(side === "leading" ? leadingPanelRef.current : trailingPanelRef.current);
      return;
    }
    focusRevealedActionRef.current = true;
    settle(side);
  }

  function closeAndRefocusRow() {
    const origin = keyboardOriginRef.current;
    keyboardOriginRef.current = null;
    const actionHadFocus =
      document.activeElement instanceof Node &&
      (leadingPanelRef.current?.contains(document.activeElement) === true ||
        trailingPanelRef.current?.contains(document.activeElement) === true);
    settle(null);
    if (!actionHadFocus) return;
    if (origin?.isConnected === true) origin.focus();
    else contentRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
  }

  function selectAction<ActionType extends IosSwipeAction>(action: Readonly<ActionType>) {
    closeAndRefocusRow();
    action.onSelect();
  }

  function handleKeyDown<EventType extends ReactKeyboardEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !event.currentTarget.contains(target)
    ) {
      return;
    }
    if (event.key === "Escape") {
      if (!openSide) return;
      event.preventDefault();
      closeAndRefocusRow();
      return;
    }
    if (target.isContentEditable || target.matches("input, textarea, select")) return;
    if (!(contentRef.current?.contains(target) ?? false)) return;
    if (event.key === "ArrowLeft") {
      if (openSide === "leading") settle(null);
      else if (trailingActions.length > 0) revealFromKeyboard("trailing", target);
      else return;
      event.preventDefault();
    } else if (event.key === "ArrowRight") {
      if (openSide === "trailing") settle(null);
      else if (leadingActions.length > 0) revealFromKeyboard("leading", target);
      else return;
      event.preventDefault();
    }
  }

  function closeWhenFocusLeaves<EventType extends ReactFocusEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (!openSide) return;
    const nextFocus = event.relatedTarget;
    if (!(nextFocus instanceof Node) || event.currentTarget.contains(nextFocus)) return;
    keyboardOriginRef.current = null;
    settle(null);
  }

  function handlePointerDown<EventType extends ReactPointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      axis: null,
      pointerId: event.pointerId,
      startOffset: offsetRef.current,
      startX: event.clientX,
      startY: event.clientY,
    };
  }

  function handlePointerMove<EventType extends ReactPointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (drag.axis === null) {
      if (Math.abs(deltaX) < axisLockDistance && Math.abs(deltaY) < axisLockDistance) return;
      drag.axis = Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical";
      if (drag.axis === "horizontal") event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (drag.axis !== "horizontal") return;
    suppressClickRef.current = true;
    applyOffset(clampOffset(drag.startOffset + deltaX), false);
  }

  function handlePointerEnd<EventType extends ReactPointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.axis === "horizontal") releaseAt(offsetRef.current);
  }

  return (
    <div
      role="presentation"
      ref={containerRef}
      className={cn("relative overflow-hidden", className)}
      onBlur={closeWhenFocusLeaves}
      onKeyDown={handleKeyDown}
      onWheel={function swipeWithTrackpad<EventType extends React.WheelEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        applyOffset(clampOffset(offsetRef.current - event.deltaX), false);
        if (wheelTimeoutRef.current !== null) window.clearTimeout(wheelTimeoutRef.current);
        wheelTimeoutRef.current = window.setTimeout(function settleAfterWheel() {
          wheelTimeoutRef.current = null;
          releaseAt(offsetRef.current);
        }, 140);
      }}
    >
      {leadingActions.length > 0 ? (
        <div ref={leadingPanelRef} className="absolute inset-y-0 left-0 flex w-0 overflow-hidden">
          {leadingActions.map(function renderLeadingAction<ActionType extends IosSwipeAction>(
            action: Readonly<ActionType>,
          ) {
            return (
              <IosSwipeActionButton
                key={action.id}
                action={action}
                hidden={openSide !== "leading"}
                onSelect={function selectLeadingAction() {
                  selectAction(action);
                }}
              />
            );
          })}
        </div>
      ) : null}
      {trailingActions.length > 0 ? (
        <div
          ref={trailingPanelRef}
          className="absolute inset-y-0 right-0 flex w-0 flex-row-reverse overflow-hidden"
        >
          {trailingActions.map(function renderTrailingAction<ActionType extends IosSwipeAction>(
            action: Readonly<ActionType>,
          ) {
            return (
              <IosSwipeActionButton
                key={action.id}
                action={action}
                hidden={openSide !== "trailing"}
                onSelect={function selectTrailingAction() {
                  selectAction(action);
                }}
              />
            );
          })}
        </div>
      ) : null}
      <div
        ref={contentRef}
        className="relative touch-pan-y bg-inherit"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={function suppressClickAfterSwipe<
          EventType extends React.MouseEvent<HTMLDivElement>,
        >(event: Readonly<EventType>) {
          if (suppressClickRef.current || offsetRef.current !== 0) {
            event.preventDefault();
            event.stopPropagation();
            suppressClickRef.current = false;
            if (offsetRef.current !== 0) settle(null);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

function focusNearestAction<PanelType extends HTMLElement>(panel: Readonly<PanelType> | null) {
  const nearestAction = panel?.lastElementChild;
  if (nearestAction instanceof HTMLElement) nearestAction.focus();
}
