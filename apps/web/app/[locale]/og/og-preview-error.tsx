import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { OgPreviewLabels } from "../../../lib/og/labels";
import type { PreviewState } from "../../../lib/og/types";

interface OgPreviewErrorProps {
  readonly labels: OgPreviewLabels;
  readonly preview: Promise<PreviewState>;
}

export async function OgPreviewError({
  labels,
  preview,
}: OgPreviewErrorProps): Promise<React.JSX.Element | null> {
  const state = await preview;
  if (state.status !== "error") return null;

  return (
    <Text className="px-5 pt-2 text-ios-footnote text-ios-red">{labels.errors[state.error]}</Text>
  );
}
