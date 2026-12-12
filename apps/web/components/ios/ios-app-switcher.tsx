"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { lazy, startTransition, Suspense, useState } from "react";

import { consumeResult } from "../../lib/consume-result";
import { getToolDirectoryPromise } from "../../lib/tools/tool-directory-client";
import { useHasOpened } from "../use-has-opened";
import { importAppSwitcherSheet } from "./import-app-switcher-sheet";
import { IosAppSwitcherContext, type IosAppSwitcherLabels } from "./ios-app-switcher-context";
import { IosErrorBoundary } from "./ios-error-boundary";

interface IosAppSwitcherProps {
  readonly children: ReactNode;
  readonly currentHref: string;
  readonly labels: IosAppSwitcherLabels;
}

const IosAppSwitcherSheet = lazy(async function loadAppSwitcherSheet() {
  const loaded = await importAppSwitcherSheet();
  return { default: loaded.IosAppSwitcherSheet };
});

export function IosAppSwitcher<Props extends IosAppSwitcherProps>({
  children,
  currentHref,
  labels,
}: Readonly<Props>): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [isPrepared, setIsPrepared] = useState(false);
  const hasOpened = useHasOpened(isOpen);

  return (
    <IosAppSwitcherContext
      value={{
        labels,
        openAppSwitcher: function openAppSwitcher() {
          setIsOpen(true);
        },
        prepareAppSwitcher: function prepareAppSwitcher() {
          void getToolDirectoryPromise(labels.locale);
          if (isPrepared) return;
          void consumeResult(
            importAppSwitcherSheet(),
            function renderClosedSheetAhead() {
              startTransition(function markPrepared() {
                setIsPrepared(true);
              });
            },
            function leaveSheetUnprepared() {},
          );
        },
      }}
    >
      {children}
      {hasOpened || isPrepared ? (
        <IosErrorBoundary>
          <Suspense fallback={null}>
            <IosAppSwitcherSheet
              currentHref={currentHref}
              labels={labels}
              open={isOpen}
              onOpenChange={setIsOpen}
            />
          </Suspense>
        </IosErrorBoundary>
      ) : null}
    </IosAppSwitcherContext>
  );
}
