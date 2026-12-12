import type * as React from "react";

import { IosSkeleton } from "../../../../components/ios/ios-skeleton";

export default function ToolLoading(): React.JSX.Element {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <IosSkeleton className="h-56 w-full rounded-ios-xl" />
      <IosSkeleton className="h-32 w-full rounded-ios-xl" />
    </div>
  );
}
