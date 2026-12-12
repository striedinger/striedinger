"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FaviconGeneratorMessageKey } from "./favicon-generator-messages";
import type { IconDesign, IconImage } from "./icon-design";

import { IconCanvas } from "./icon-canvas";

interface FaviconPreviewsProps {
  readonly appName: string;
  readonly design: IconDesign;
  readonly image: IconImage | undefined;
  readonly messages: ToolMessages<FaviconGeneratorMessageKey>;
}

const placeholderApps = ["first", "second"] as const;

export function FaviconPreviews<Props extends FaviconPreviewsProps>({
  appName,
  design,
  image,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const title = appName || messages["My Website"];

  return (
    <section className="flex flex-col gap-3" aria-label={messages.Preview}>
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {messages.Preview}
      </Text>
      <figure
        className="flex flex-col overflow-hidden rounded-ios-xl bg-ios-tertiary-fill shadow-ios-raised"

        aria-label={messages["Browser tab"]}
      >
        <div className="flex items-end gap-1 px-2 pt-2">
          <span className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-t-ios-md bg-ios-grouped-cell px-3">
            <IconCanvas
              design={design}
              image={image}
              kind="standard"
              size={16}
              className="shrink-0"
            />
            <Text as="span" className="truncate text-ios-footnote text-ios-label">
              {title}
            </Text>
          </span>
          <span className="flex h-8 min-w-0 flex-1 items-center gap-2 px-3 opacity-60">
            <span className="size-4 shrink-0 rounded-full bg-ios-fill" />
            <span className="h-2 w-16 rounded-full bg-ios-fill" />
          </span>
        </div>
        <div className="flex h-10 items-center bg-ios-grouped-cell px-3">
          <span className="h-6 flex-1 rounded-full bg-ios-tertiary-fill" />
        </div>
      </figure>
      <figure
        aria-label={messages["Home screen"]}
        className="grid grid-cols-4 gap-x-4 gap-y-3 rounded-ios-xl bg-linear-to-br from-ios-blue to-ios-purple px-6 py-8 shadow-ios-raised"
      >
        <span className="flex flex-col items-center gap-1.5">
          <IconCanvas
            design={design}
            image={image}
            kind="opaque"
            size={60}
            className="rounded-ios-lg shadow-ios-raised"
          />
          <Text as="span" className="w-full truncate text-center text-ios-caption2 text-white">
            {title}
          </Text>
        </span>
        <span className="flex flex-col items-center gap-1.5">
          <IconCanvas
            design={design}
            image={image}
            kind="maskable"
            size={60}
            className="rounded-full shadow-ios-raised"
          />
          <Text as="span" className="w-full truncate text-center text-ios-caption2 text-white">
            Android
          </Text>
        </span>
        {placeholderApps.map(function renderPlaceholder(name) {
          return (
            <span key={name} className="flex flex-col items-center gap-1.5" aria-hidden="true">
              <span className="size-15 rounded-ios-lg bg-white/25" />
              <span className="h-2 w-10 rounded-full bg-white/40" />
            </span>
          );
        })}
      </figure>
    </section>
  );
}
