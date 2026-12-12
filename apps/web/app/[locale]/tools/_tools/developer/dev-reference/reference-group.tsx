import type * as React from "react";
import type { ReactNode } from "react";

import { useId } from "react";

import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";

interface ReferenceGroupProps {
  readonly children: ReactNode;
  readonly heading: string;
}

export function ReferenceGroup<Props extends ReferenceGroupProps>({
  children,
  heading,
}: Readonly<Props>): React.JSX.Element {
  const headingId = useId();

  return (
    <IosGroupedPane heading={heading} headingId={headingId}>
      <ul className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0 [&>li]:relative [&>li]:px-4 [&>li]:py-2.5 [&>li:not(:last-child)]:after:absolute [&>li:not(:last-child)]:after:right-0 [&>li:not(:last-child)]:after:bottom-0 [&>li:not(:last-child)]:after:left-4 [&>li:not(:last-child)]:after:h-px [&>li:not(:last-child)]:after:scale-y-50 [&>li:not(:last-child)]:after:bg-ios-separator">
        {children}
      </ul>
    </IosGroupedPane>
  );
}
