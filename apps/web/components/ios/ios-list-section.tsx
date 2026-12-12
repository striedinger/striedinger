import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasContent } from "./has-content";

type IosListSectionHeaderVariant = "default" | "prominent";

interface IosListSectionProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly footer?: ReactNode;
  readonly header?: ReactNode;
  readonly headerVariant?: IosListSectionHeaderVariant;
  readonly label?: string;
  readonly listClassName?: string;
}

export function IosListSection<Props extends IosListSectionProps>({
  children,
  className,
  footer,
  header,
  headerVariant = "default",
  label,
  listClassName,
}: Readonly<Props>): React.JSX.Element {
  return (
    <section aria-label={label} className={cn("flex flex-col px-4", className)}>
      {hasContent(header) ? (
        <Text
          as="h2"
          className={cn(
            headerVariant === "prominent"
              ? "pt-3 pb-2 text-ios-title2 font-bold text-ios-label"
              : "px-5 pt-4 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label",
          )}
        >
          {header}
        </Text>
      ) : null}
      <ul
        className={cn(
          "m-0 list-none overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0",
          listClassName,
        )}
      >
        {children}
      </ul>
      {hasContent(footer) ? (
        <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">{footer}</Text>
      ) : null}
    </section>
  );
}
