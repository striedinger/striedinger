export const stockTimeframes = ["1D", "1W", "1M", "3M", "1Y", "5Y", "MAX"] as const;

export type StockTimeframe = (typeof stockTimeframes)[number];

export const stockTimeframeFreshnessSeconds: Record<StockTimeframe, number> = {
  "1D": 30,
  "1W": 60,
  "1M": 300,
  "3M": 900,
  "1Y": 1_800,
  "5Y": 21_600,
  MAX: 86_400,
};

export interface StockIdentity {
  readonly currency: string;
  readonly exchange: string;
  readonly name: string;
  readonly symbol: string;
}

export interface StockPoint {
  readonly close: number;
  readonly date: string;
  readonly high: number;
  readonly low: number;
  readonly open: number;
  readonly volume: number;
}

export interface StockSeries {
  readonly identity: StockIdentity;
  readonly isDemo: boolean;
  readonly points: readonly StockPoint[];
  readonly timeframe: StockTimeframe;
}

export interface StockQuote {
  readonly change: number;
  readonly changePercent: number;
  readonly currency: string;
  readonly price: number;
  readonly sparkline: readonly number[];
  readonly symbol: string;
}

export interface StockDetail {
  readonly series: StockSeries | null;
  readonly stock: StockIdentity;
}

export interface StocksLabels {
  readonly added: string;
  readonly addToWatchlist: string;
  readonly afterHours: string;
  readonly attribution: string;
  readonly chart: string;
  readonly chartHelp: string;
  readonly close: string;
  readonly copied: string;
  readonly dataUnavailable: string;
  readonly demo: string;
  readonly description: string;
  readonly emptyWatchlist: string;
  readonly high: string;
  readonly loading: string;
  readonly low: string;
  readonly marketClosed: string;
  readonly marketOpen: string;
  readonly open: string;
  readonly price: string;
  readonly preMarket: string;
  readonly remove: string;
  readonly search: string;
  readonly searchHelp: string;
  readonly searchPlaceholder: string;
  readonly share: string;
  readonly title: string;
  readonly toggleChange: string;
  readonly volume: string;
  readonly watchlist: string;
}
