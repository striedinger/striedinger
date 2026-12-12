import type * as React from "react";

import type { OgPreviewLabels } from "../../../lib/og/labels";

import { loadPreviewMetadata } from "./load-preview-metadata";
import { OgPreviewForm } from "./og-preview-form";

interface OgPreviewFromUrlProps {
  readonly action: string;
  readonly labels: OgPreviewLabels;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function OgPreviewFromUrl({
  action,
  labels,
  searchParams,
}: OgPreviewFromUrlProps): Promise<React.JSX.Element> {
  const { url } = await searchParams;
  const initialUrl = (Array.isArray(url) ? url[0] : url)?.slice(0, 2048).trim() ?? "";

  return (
    <OgPreviewForm
      action={action}
      defaultUrl={initialUrl}
      labels={labels}
      preview={initialUrl ? loadPreviewMetadata(initialUrl) : null}
    />
  );
}
