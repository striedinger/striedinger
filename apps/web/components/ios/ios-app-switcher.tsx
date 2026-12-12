"use client";

import type { ReactNode } from "react";

import { lazy, startTransition, Suspense, useState } from "react";

import { getToolDirectoryPromise } from "../../lib/tools/tool-directory-client";
import { useHasOpened } from "../use-has-opened";
import { importAppSwitcherSheet } from "./import-app-switcher-sheet";
import { IosAppSwitcherContext, type IosAppSwitcherLabels } from "./ios-app-switcher-context";
import { IosErrorBoundary } from "./ios-error-boundary";

interface IosAppSwitcherProps {
  children: ReactNode;
  currentHref: string;
  labels: IosAppSwitcherLabels;
}

const IosAppSwitcherSheet = lazy(function loadAppSwitcherSheet() {
  return importAppSwitcherSheet().then(function selectSheet(module) {
    return { default: module.IosAppSwitcherSheet };
  });
});

export function IosAppSwitcher({ children, currentHref, labels }: IosAppSwitcherProps) {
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
          importAppSwitcherSheet().then(
            function renderClosedSheetAhead() {
              startTransition(function markPrepared() {
                setIsPrepared(true);
              });
              return undefined;
            },
            function leaveSheetUnprepared() {
              return undefined;
            },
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
