import type { Locale } from "@workspace/i18n";
import type { Metadata } from "next";

import { localizePath, type SitePath } from "../../../lib/locale-path";
import { createPageMetadata } from "../../../lib/seo";
import { hasText } from "../../../lib/values";
import { getPodcastTranslator } from "../../../messages/podcasts/get-translator";

interface PodcastsMetadataOptions {
  readonly description?: string | undefined;
  readonly indexable?: boolean;
  readonly locale: Locale;
  readonly path: SitePath;
  readonly title?: string | undefined;
}

export async function createPodcastsMetadata({
  description,
  indexable = true,
  locale,
  path,
  title,
}: PodcastsMetadataOptions): Promise<Metadata> {
  const translate = await getPodcastTranslator(locale);
  const appName = translate("Podcasts");
  const metadata = createPageMetadata({
    title: hasText(title) ? `${title} · ${appName}` : appName,
    description:
      description ??
      translate(
        "Discover shows, follow your favorites, and listen with a familiar player. Your library stays on this device.",
      ),
    imagePath: `${localizePath("/podcasts", locale)}/opengraph-image`,
    locale,
    path,
  });
  return indexable ? metadata : { ...metadata, robots: { index: false, follow: true } };
}
