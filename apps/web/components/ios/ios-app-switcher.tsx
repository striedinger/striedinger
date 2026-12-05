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
  /** The path of the app showing the switcher, such as `/notes`. */
  currentHref: string;
  labels: IosAppSwitcherLabels;
}

const IosAppSwitcherSheet = lazy(function loadAppSwitcherSheet() {
  return importAppSwitcherSheet().then(function selectSheet(module) {
    return { default: module.IosAppSwitcherSheet };
  });
});

/**
 * Lets any screen of a native app open the sheet that links to the other apps and tools. The
 * sheet's code and the translated tool directory load the first time a switcher button is
 * touched, hovered, or focused, and the closed sheet then renders in the background, so the
 * tap that opens it only has to play the slide.
 */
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
