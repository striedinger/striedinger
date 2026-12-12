import type * as React from "react";

import { IosSkeleton } from "../../../components/ios/ios-skeleton";

export function CardResultSkeleton(): React.JSX.Element {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <IosSkeleton className="aspect-[1.91] w-full rounded-ios-xl" />
      <IosSkeleton className="h-24 w-full rounded-ios-xl" />
      <IosSkeleton className="h-36 w-full rounded-ios-xl" />
    </div>
  );
}
