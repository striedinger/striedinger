import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { hasContent } from "./has-content";

interface IosGroupedPaneProps {
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly heading: string;
  readonly headingId: string;
}

export function IosGroupedPane<Props extends IosGroupedPaneProps>({
  action,
  children,
  footer,
  heading,
  headingId,
}: Readonly<Props>): React.JSX.Element {
  return (
    <section className="flex min-w-0 flex-col" aria-labelledby={headingId}>
      <div className="flex min-h-9 items-end justify-between gap-3 px-5 pb-1.5">
        <Text
          as="h2"
          id={headingId}
          className="text-ios-subheadline font-semibold text-ios-secondary-label"
        >
          {heading}
        </Text>
        {action}
      </div>
      {children}
      {hasContent(footer) ? <div className="flex flex-col gap-1 px-5 pt-2">{footer}</div> : null}
    </section>
  );
}
