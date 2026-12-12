import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

interface PodcastShelfProps {
  readonly children: ReactNode;
  readonly title: string;
}

export function PodcastShelf<Props extends PodcastShelfProps>({
  children,
  title,
}: Readonly<Props>): React.JSX.Element {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <Text as="h2" className="px-4 text-ios-title2 font-bold text-ios-label">
        {title}
      </Text>
      <ul className="m-0 flex snap-x snap-mandatory scroll-px-4 scrollbar-none list-none gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [&::-webkit-scrollbar]:hidden">
        {children}
      </ul>
    </section>
  );
}
