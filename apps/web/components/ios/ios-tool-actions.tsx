"use client";

import type { ReactNode } from "react";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { iosToolActionsSlot } from "./ios-tool-actions-slot";

function subscribeToNothing() {
  return function unsubscribeFromNothing() {};
}

function findSlot() {
  return document.querySelector(`[${iosToolActionsSlot}]`);
}

function findNoSlot() {
  return null;
}

export function IosToolActions<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>) {
  const slot = useSyncExternalStore(subscribeToNothing, findSlot, findNoSlot);
  return slot ? createPortal(children, slot) : null;
}
