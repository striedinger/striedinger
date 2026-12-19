import type { Viewport } from "next";
import type * as React from "react";
import type { ReactNode } from "react";

import { getAppSwitcherLabels } from "../../../components/ios/get-app-switcher-labels";
import { IosAppFrame } from "../../../components/ios/ios-app-frame";
import { getRequestLocale } from "../../get-request-locale";
import { gridlockFrameClassName } from "./gridlock-frame";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#1b1d33",
};

export default async function GridlockLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const appSwitcherLabels = await getAppSwitcherLabels(locale);

  return (
    <IosAppFrame
      className={gridlockFrameClassName}
      appSwitcher={{ currentHref: "/gridlock", labels: appSwitcherLabels }}
    >
      {children}
    </IosAppFrame>
  );
}
