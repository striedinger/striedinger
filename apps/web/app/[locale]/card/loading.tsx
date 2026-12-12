import type * as React from "react";

import { IosSkeleton } from "../../../components/ios/ios-skeleton";

export default function CardLoading(): React.JSX.Element {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <IosSkeleton className="h-13 w-full rounded-ios-xl" />
      <IosSkeleton className="h-12.5 w-full rounded-full" />
    </div>
  );
}
