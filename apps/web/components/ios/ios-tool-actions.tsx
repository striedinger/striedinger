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

export function IosToolActions({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(subscribeToNothing, findSlot, findNoSlot);
  return slot ? createPortal(children, slot) : null;
}
