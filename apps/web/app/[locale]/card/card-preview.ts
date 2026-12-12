import type { Metadata } from "next";

import { cacheLife } from "next/cache";
import { cache } from "react";
import "server-only";

import type { PreviewErrorCode } from "../../../lib/og/types";

import { getClientIdentifier } from "../../../lib/client-identifier";
import { fetchPageHtml } from "../../../lib/og/fetch-page-html";
import { parsePageMetadata } from "../../../lib/og/parse-page-metadata";
import { PreviewError } from "../../../lib/og/preview-error";
import { enforcePreviewRateLimit } from "../../../lib/og/rate-limit";
import { validatePublicUrl } from "../../../lib/og/validate-public-url";
import { singleSearchParam } from "../../../lib/search-params";

const targetCacheSeconds = 300;

export type CardSearchParams = Record<string, string | string[] | undefined>;

export type CardPreview =
  | { readonly status: "idle" }
  | { readonly status: "error"; readonly targetUrl: string; readonly error: PreviewErrorCode }
  | {
      readonly status: "ready";
      readonly targetUrl: string;
      readonly title: string;
      readonly description: string;
      readonly image: string;
      readonly previewImage: string;
    };

export function getCardParams<SearchParamsType extends CardSearchParams>(
  searchParams: Readonly<SearchParamsType>,
) {
  return { targetUrl: singleSearchParam(searchParams["url"])?.trim() ?? "" };
}

export const resolveCardPreview = cache(async function resolveCardPreview(
  targetUrl: string,
): Promise<CardPreview> {
  if (!targetUrl) {
    return { status: "idle" };
  }

  try {
    await enforcePreviewRateLimit(await getClientIdentifier());
  } catch (error) {
    return {
      status: "error",
      targetUrl,
      error: error instanceof PreviewError ? error.code : "unreachable",
    };
  }

  const target = await fetchTargetCard(targetUrl);

  if (target.status === "error") {
    return { status: "error", targetUrl, error: target.error };
  }

  return {
    status: "ready",
    targetUrl,
    title: target.card.title,
    description: target.card.description,
    image: target.card.image,
    previewImage: target.card.previewImage,
  };
});

export function createCardMetadata(preview: CardPreview): Metadata {
  if (preview.status !== "ready") {
    return {
      title: "Link Card Maker",
      robots: { follow: false, index: false },
    };
  }

  return {
    title: preview.title,
    description: preview.description || undefined,
    robots: { follow: false, index: false },
    openGraph: {
      title: preview.title,
      description: preview.description || undefined,
      url: preview.targetUrl,
      images: preview.image ? [preview.image] : undefined,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: preview.title,
      description: preview.description || undefined,
      images: preview.image ? [preview.image] : undefined,
    },
  };
}

interface TargetCard {
  readonly description: string;
  readonly image: string;
  readonly previewImage: string;
  readonly title: string;
}

type TargetCardResult =
  | { readonly status: "ok"; readonly card: TargetCard }
  | { readonly status: "error"; readonly error: PreviewErrorCode };

async function fetchTargetCard(targetUrl: string): Promise<TargetCardResult> {
  "use cache";
  cacheLife({ revalidate: targetCacheSeconds });

  try {
    const { html, url } = await fetchPageHtml(targetUrl);
    const metadata = parsePageMetadata(html, url);

    return {
      status: "ok",
      card: {
        description: metadata.twitterDescription,
        image: metadata.twitterImage,
        previewImage: await sanitizeRenderImage(metadata.twitterImage),
        title: metadata.twitterTitle,
      },
    };
  } catch (error) {
    cacheLife({ stale: 10, revalidate: 30, expire: 60 });
    return {
      status: "error",
      error: error instanceof PreviewError ? error.code : "unreachable",
    };
  }
}

async function sanitizeRenderImage(value: string): Promise<string> {
  if (!value) {
    return "";
  }

  try {
    const validatedImage = await validatePublicUrl(value);
    return validatedImage.url.toString();
  } catch {
    return "";
  }
}
