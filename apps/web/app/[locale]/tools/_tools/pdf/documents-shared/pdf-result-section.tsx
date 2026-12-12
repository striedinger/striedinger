"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatBytes } from "../../../../../../lib/format-bytes";

interface PdfResultSectionProps {
  readonly children?: ReactNode;
  readonly downloadLabel: string;
  readonly footer?: ReactNode;
  readonly heading: string;
  readonly name: string;
  readonly onDownload: () => void;
  readonly size: number;
}

export function PdfResultSection<Props extends PdfResultSectionProps>({
  children,
  downloadLabel,
  footer,
  heading,
  name,
  onDownload,
  size,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div aria-live="polite">
      <IosListSection className="px-0" header={heading} footer={footer}>
        <li className="relative flex min-h-14 items-center gap-3 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text as="span" numberOfLines={1} title={name} className="text-ios-body text-ios-label">
              {name}
            </Text>
            <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
              {formatBytes(size)}
            </Text>
          </span>
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
            onClick={onDownload}
          >
            <DownloadIcon aria-hidden="true" />
            {downloadLabel}
          </button>
        </li>
        {children}
      </IosListSection>
    </div>
  );
}
