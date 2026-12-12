"use client";
import type * as React from "react";

import { lazy, Suspense } from "react";

import type { IosAlertProps } from "./ios-alert-dialog";

import { useHasOpened } from "../use-has-opened";

const IosAlertDialog = lazy(async function importAlertDialog() {
  const loaded = await import("./ios-alert-dialog");
  return { default: loaded.IosAlertDialog };
});

export function IosAlert(props: IosAlertProps): React.JSX.Element | null {
  const hasOpened = useHasOpened(props.open);
  return hasOpened ? (
    <Suspense fallback={null}>
      <IosAlertDialog {...props} />
    </Suspense>
  ) : null;
}
