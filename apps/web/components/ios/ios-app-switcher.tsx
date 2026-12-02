"use client";

import type { ReactNode } from "react";

import { lazy, Suspense, useState } from "react";

import { getToolDirectoryPromise } from "../../lib/tools/tool-directory-client";
import { useHasOpened } from "../use-has-opened";
import { importAppSwitcherSheet } from "./import-app-switcher-sheet";
import { IosAppSwitcherContext, type IosAppSwitcherLabels } from "./ios-app-switcher-context";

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
 * touched, hovered, or focused.
 */
export function IosAppSwitcher({ children, currentHref, labels }: IosAppSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const hasOpened = useHasOpened(isOpen);

  return (
    <IosAppSwitcherContext
      value={{
        labels,
        openAppSwitcher: function openAppSwitcher() {
          setIsOpen(true);
        },
        prepareAppSwitcher: function prepareAppSwitcher() {
          void importAppSwitcherSheet();
          void getToolDirectoryPromise(labels.locale);
        },
      }}
    >
      {children}
      {hasOpened ? (
        <Suspense fallback={null}>
          <IosAppSwitcherSheet
            currentHref={currentHref}
            labels={labels}
            open={isOpen}
            onOpenChange={setIsOpen}
          />
        </Suspense>
      ) : null}
    </IosAppSwitcherContext>
  );
}
