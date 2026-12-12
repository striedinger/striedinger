import type { Metadata, Viewport } from "next";
import type * as React from "react";
import type { ReactNode } from "react";

import { isLocale, supportedLocales } from "@workspace/i18n";
import { notFound } from "next/navigation";

import { localizePath } from "../../lib/locale-path";
import { createPageMetadata, getOpenGraphLocale, siteName, siteUrl } from "../../lib/seo";
import { hasText } from "../../lib/values";
import { getTranslator } from "../../messages/get-translator";
import { getRequestLocale } from "../get-request-locale";

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf7f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1117" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getTranslator(locale);
  const title = translate("Hugo Striedinger - Senior Software Engineer");
  const description = translate(
    "Hugo Striedinger is a Colombian-born senior software engineer based in New York, with experience at SpaceX, Twitter Inc., and X Corp.",
  );
  const localizedHomePath = localizePath("/", locale);
  const socialImagePath =
    localizedHomePath === "/" ? "/opengraph-image" : `${localizedHomePath}/opengraph-image`;
  const verification = createVerificationMetadata();

  return {
    ...createPageMetadata({ title, description, locale, path: "/" }),
    metadataBase: new URL(siteUrl),
    title: {
      default: title,
      template: `%s | Hugo Striedinger`,
    },
    applicationName: "Hugo Striedinger",
    authors: [{ name: "Hugo Striedinger", url: "https://striedinger.co" }],
    creator: "Hugo Striedinger",
    publisher: "Hugo Striedinger",
    category: "technology",
    ...(verification ? { verification } : {}),
    formatDetection: {
      address: false,
      email: false,
      telephone: false,
    },
    openGraph: {
      type: "profile",
      url: localizedHomePath,
      locale: getOpenGraphLocale(locale),
      siteName,
      title,
      description,
      firstName: "Hugo",
      lastName: "Striedinger",
      username: "striedinger",
      images: [
        {
          url: socialImagePath,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
  };
}

function createVerificationMetadata(): Metadata["verification"] | undefined {
  const google = process.env.GOOGLE_SITE_VERIFICATION;
  const bing = process.env.BING_SITE_VERIFICATION;

  if (!hasText(google) && !hasText(bing)) {
    return undefined;
  }

  return {
    ...(hasText(google) ? { google } : {}),
    ...(hasText(bing) ? { other: { "msvalidate.01": bing } } : {}),
  };
}

interface LocaleRootLayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly locale: string }>;
}

export function generateStaticParams() {
  return supportedLocales.map(function createLocaleParam(locale) {
    return { locale };
  });
}

export default async function LocaleRootLayout<Props extends LocaleRootLayoutProps>({
  children,
  params,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}
