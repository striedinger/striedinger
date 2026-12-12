import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { IosContentUnavailable } from "./ios-content-unavailable";

interface IosFileEmptyStateProps {
  readonly description: string;
  readonly icon: ReactNode;
  readonly note: string;
  readonly title: string;
}

export function IosFileEmptyState<Props extends IosFileEmptyStateProps>({
  description,
  icon,
  note,
  title,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div className="flex flex-col pt-2">
      <div className="rounded-ios-2xl border-2 border-dashed border-ios-separator bg-ios-grouped-cell">
        <IosContentUnavailable
          className="px-6 pt-12 pb-12"
          icon={icon}
          title={title}
          description={description}
        />
      </div>
      <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">{note}</Text>
    </div>
  );
}
