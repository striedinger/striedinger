"use client";
import type * as React from "react";

import { Suspense } from "react";

import type { StockDetail, StockIdentity, StocksLabels, StockTimeframe } from "./types";

import { IosSheet } from "../../../components/ios/ios-sheet";
import { StockDetailActions } from "./stock-detail-actions";
import { StockDetailContent } from "./stock-detail-content";
import { StockDetailName } from "./stock-detail-name";

interface StockDetailSheetProps {
  readonly detail: Promise<StockDetail | null>;
  readonly isInWatchlist: boolean;
  readonly isNavigating: boolean;
  readonly labels: StocksLabels;
  readonly locale: string;
  readonly onAdd: (stock: StockIdentity) => void;
  readonly onClosed: () => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelectTimeframe: (timeframe: StockTimeframe) => void;
  readonly open: boolean;
  readonly stock: StockIdentity;
  readonly timeframe: StockTimeframe;
}

export function StockDetailSheet({
  detail,
  isInWatchlist,
  isNavigating,
  labels,
  locale,
  onAdd,
  onClosed,
  onOpenChange,
  onSelectTimeframe,
  open,
  stock,
  timeframe,
}: StockDetailSheetProps): React.JSX.Element {
  const actionsProps = { isInWatchlist, labels, onAdd, stock, timeframe };
  const contentProps = { isNavigating, labels, locale, onSelectTimeframe, stock, timeframe };

  return (
    <IosSheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={function reportClosed(isOpen) {
        if (!isOpen) onClosed();
      }}
      closeLabel={labels.close}
      detent="large"
      titleAlignment="leading"
      title={stock.symbol}
      subtitle={
        <Suspense fallback={stock.name}>
          <StockDetailName detail={detail} stock={stock} />
        </Suspense>
      }
      trailing={
        <Suspense fallback={<StockDetailActions detail={null} {...actionsProps} />}>
          <StockDetailActions detail={detail} {...actionsProps} />
        </Suspense>
      }
      contentClassName="px-5 pt-2 pb-6"
    >
      <Suspense fallback={<StockDetailContent detail={null} {...contentProps} />}>
        <StockDetailContent detail={detail} {...contentProps} />
      </Suspense>
    </IosSheet>
  );
}
