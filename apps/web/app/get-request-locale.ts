import { isLocale, type Locale } from "@workspace/i18n";
import { locale as readLocaleParam } from "next/root-params";

export async function getRequestLocale(): Promise<Locale> {
  const locale = await readLocaleParam();
  return locale && isLocale(locale) ? locale : "en";
}

export async function getRouteLocale(
  params: Promise<{ readonly locale: string }>,
): Promise<Locale> {
  const { locale } = await params;
  return isLocale(locale) ? locale : "en";
}
