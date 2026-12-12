import { IosSkeleton } from "../../../components/ios/ios-skeleton";
import { StockWatchlistRowsSkeleton } from "./stock-watchlist-rows-skeleton";

export function StockDashboardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <IosSkeleton className="mx-4 h-11 rounded-full" />
      <StockWatchlistRowsSkeleton />
    </div>
  );
}
