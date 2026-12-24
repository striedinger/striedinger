export type TrainStop = readonly [stationId: string, arrivalSeconds: number];

export interface LiveTrain {
  readonly id: string;
  readonly route: string;
  readonly direction: "N" | "S";
  readonly destination: string;
  readonly origin: TrainStop | null;
  readonly approachStationId: string | null;
  readonly stops: readonly TrainStop[];
}

export interface LiveTrainSnapshot {
  readonly trains: readonly LiveTrain[];
  readonly updatedAt: number;
  readonly isComplete: boolean;
}

export interface LiveBus {
  readonly id: string;
  readonly route: string;
  readonly color: string;
  readonly headsign: string;
  readonly nextStop: string;
  readonly updatedAt: number;
  readonly path: string;
}

export interface MapStation {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly routes: readonly string[];
}

export interface TrackSegment {
  readonly key: string;
  readonly routes: readonly string[];
  readonly path: ReadonlyArray<readonly [number, number]>;
}

export interface MapFeatureCollection<Geometry, Properties> {
  readonly type: "FeatureCollection";
  readonly features: Array<{
    readonly type: "Feature";
    readonly geometry: Geometry;
    readonly properties: Properties;
  }>;
}

export interface PointGeometry {
  readonly type: "Point";
  readonly coordinates: [number, number];
}

export interface LineGeometry {
  readonly type: "LineString";
  readonly coordinates: Array<[number, number]>;
}

export type MapSelection =
  | { readonly kind: "station"; readonly id: string }
  | { readonly kind: "train"; readonly id: string }
  | { readonly kind: "bus"; readonly id: string };

export interface SubwayMapLabels {
  readonly title: string;
  readonly searchPlaceholder: string;
  readonly backToArrivals: string;
  readonly clearSearch: string;
  readonly noResults: string;
  readonly allLines: string;
  readonly showLine: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly view3d: string;
  readonly view2d: string;
  readonly showBuses: string;
  readonly hideBuses: string;
  readonly busesNearby: string;
  readonly zoomForBuses: string;
  readonly busesUnavailable: string;
  readonly bus: string;
  readonly nextStop: string;
  readonly busPositions: string;
  readonly busGone: string;
  readonly showLocation: string;
  readonly locating: string;
  readonly locationError: string;
  readonly subwayStation: string;
  readonly departures: string;
  readonly noDepartures: string;
  readonly loadingDepartures: string;
  readonly toward: string;
  readonly minutes: string;
  readonly now: string;
  readonly close: string;
  readonly nextStops: string;
  readonly line: string;
  readonly trainsRunning: string;
  readonly live: string;
  readonly updated: string;
  readonly liveUnavailable: string;
  readonly partialData: string;
  readonly estimatedPositions: string;
  readonly trainGone: string;
  readonly nearbyArrivals: string;
  readonly centerOnMap: string;
  readonly showMore: string;
  readonly showLess: string;
  readonly northbound: string;
  readonly southbound: string;
}
