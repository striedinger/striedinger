import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasText } from "../../lib/values";

interface IosContentUnavailableProps {
  readonly className?: string;
  readonly description?: string;
  readonly icon: ReactNode;
  readonly title: string;
}

export function IosContentUnavailable<Props extends IosContentUnavailableProps>({
  className,
  description,
  icon,
  title,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1.5 px-10 pt-[14vh] pb-10 text-center",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="mb-2 flex text-ios-secondary-label [&_svg]:size-14 [&_svg]:stroke-[1.6]"
      >
        {icon}
      </span>
      <Text className="text-ios-title2 font-bold text-ios-label">{title}</Text>
      {hasText(description) ? (
        <Text className="max-w-xs text-ios-subheadline text-ios-secondary-label">
          {description}
        </Text>
      ) : null}
    </div>
  );
}
