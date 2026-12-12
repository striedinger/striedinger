"use server";

import { isLocale, localeCookieName, type Locale } from "@workspace/i18n";
import { cookies } from "next/headers";

export async function saveLocale(locale: Locale) {
  if (!isLocale(locale)) throw new TypeError("Unsupported locale");
  const jar = await cookies();
  jar.set(localeCookieName, locale, { maxAge: 60 * 60 * 24 * 365, path: "/", sameSite: "lax" });
}
