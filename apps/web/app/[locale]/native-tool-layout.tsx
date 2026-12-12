import type { Viewport } from "next";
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
  children: ReactNode;
  href: string;
  tintClassName: string;
  title?: string;
  contentWidth?: string;
}

export async function NativeToolLayout({
  children,
  contentWidth,
  href,
  tintClassName,
  title,
}: NativeToolLayoutProps) {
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
