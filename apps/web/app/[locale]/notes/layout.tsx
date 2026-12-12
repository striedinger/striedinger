import type { Viewport } from "next";
import type * as React from "react";
import type { ReactNode } from "react";

import { Suspense } from "react";

import { getAppSwitcherLabels } from "../../../components/ios/get-app-switcher-labels";
import { IosAppFrame } from "../../../components/ios/ios-app-frame";
import { getRequestLocale } from "../../get-request-locale";
import { notesFrameClassName } from "./notes-frame";
import { NotesLoader } from "./notes-loader";
import { NotesSkeleton } from "./notes-skeleton";

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

interface NotesLayoutProps {
  readonly children: ReactNode;
}

export default async function NotesLayout<Props extends NotesLayoutProps>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const appSwitcherLabels = await getAppSwitcherLabels(await getRequestLocale());

  return (
    <IosAppFrame
      className={notesFrameClassName}
      appSwitcher={{ currentHref: "/notes", labels: appSwitcherLabels }}
    >
      <Suspense fallback={<NotesSkeleton />}>
        <NotesLoader />
      </Suspense>
      {children}
    </IosAppFrame>
  );
}
