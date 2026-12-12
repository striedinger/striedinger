import type { Viewport } from "next";
import type * as React from "react";
import type { ReactNode } from "react";

import { getAppSwitcherLabels } from "../../components/ios/get-app-switcher-labels";
import { IosAppFrame } from "../../components/ios/ios-app-frame";
import { IosToolScreen } from "../../components/ios/ios-tool-screen";
import { hasText } from "../../lib/values";
import { getRequestLocale } from "../get-request-locale";

export const nativeToolViewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

interface NativeToolLayoutProps {
  readonly children: ReactNode;
  readonly href: string;
  readonly tintClassName: string;
  readonly title?: string;
  readonly contentWidth?: string;
}

export async function NativeToolLayout<Props extends NativeToolLayoutProps>({
  children,
  contentWidth,
  href,
  tintClassName,
  title,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const appSwitcherLabels = await getAppSwitcherLabels(locale);

  return (
    <IosAppFrame
      className={tintClassName}
      appSwitcher={{ currentHref: href, labels: appSwitcherLabels }}
    >
      {hasText(title) ? (
        <IosToolScreen title={title} contentWidth={contentWidth}>
          {children}
        </IosToolScreen>
      ) : (
        children
      )}
    </IosAppFrame>
  );
}
