import type { Viewport } from "next";
import type * as React from "react";
import type { ReactNode } from "react";

import { getAppSwitcherLabels } from "../../../components/ios/get-app-switcher-labels";
import { IosAppFrame } from "../../../components/ios/ios-app-frame";
import { getRequestLocale } from "../../get-request-locale";

const canvasFrameClassName = "[--ios-tint:#d6336c] dark:[--ios-tint:#f06595]";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function CanvasLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const appSwitcherLabels = await getAppSwitcherLabels(locale);

  return (
    <IosAppFrame
      className={canvasFrameClassName}
      appSwitcher={{ currentHref: "/canvas", labels: appSwitcherLabels }}
    >
      {children}
    </IosAppFrame>
  );
}
