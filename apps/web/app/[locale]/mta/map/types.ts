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
  readonly waitingTrains: readonly LiveTrain[];
  readonly updatedAt: number;
  readonly isComplete: boolean;
}

export interface UserLocation {
  readonly longitude: number;
  readonly latitude: number;
  readonly accuracy: number;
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

export interface BusStop {
  readonly id: string;
  readonly name: string;
  readonly longitude: number;
  readonly latitude: number;
}

export interface BusArrival {
  readonly busId: string;
  readonly route: string;
  readonly color: string;
  readonly headsign: string;
  readonly arrivalSeconds: number;
}

export interface BusStopArrivals {
  readonly stop: BusStop;
  readonly arrivals: readonly BusArrival[];
}

export interface ServiceAlert {
  readonly id: string;
  readonly routes: readonly string[];
  readonly stationIds: readonly string[];
  readonly isPlanned: boolean;
  readonly title: string;
  readonly details: string;
}

export interface StationOutage {
  readonly id: string;
  readonly kind: "elevator" | "escalator";
  readonly stationIds: readonly string[];
  readonly place: string;
  readonly returnsAt: string | null;
}

export interface ServiceStatus {
  readonly alerts: readonly ServiceAlert[];
  readonly outages: readonly StationOutage[];
}

export type WeatherKind =
  | "clear"
  | "partlyCloudy"
  | "cloudy"
  | "fog"
  | "lightRain"
  | "rain"
  | "heavyRain"
  | "snow"
  | "thunderstorm";

export interface Precipitation {
  readonly kind: "rain" | "snow";
  readonly intensity: number;
}

export interface CityWeather {
  readonly kind: WeatherKind;
  readonly celsius: number;
  readonly cloudCover: number;
  readonly visibilityMeters: number;
  readonly eastwardWind: number;
  readonly precipitation: Precipitation | null;
}

export type FerryStop = readonly [name: string, arrivalSeconds: number];

export interface LiveFerry {
  readonly id: string;
  readonly kind: "nyc" | "staten-island";
  readonly route: string;
  readonly name: string;
  readonly color: string;
  readonly destination: string;
  readonly longitude: number;
  readonly latitude: number;
  readonly heading: number;
  readonly speed: number;
  readonly updatedAt: number;
  readonly stops: readonly FerryStop[];
}

export interface FerryRoute {
  readonly color: string;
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
  | { readonly kind: "stop"; readonly id: string }
  | { readonly kind: "alerts"; readonly id: string }
  | { readonly kind: "trip"; readonly id: string }
  | { readonly kind: "bus"; readonly id: string; readonly route?: string }
  | { readonly kind: "ferry"; readonly id: string; readonly route?: string };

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
  readonly busesInView: string;
  readonly zoomForBuses: string;
  readonly busesUnavailable: string;
  readonly bus: string;
  readonly nextStop: string;
  readonly busPositions: string;
  readonly busGone: string;
  readonly showFerries: string;
  readonly hideFerries: string;
  readonly ferriesRunning: string;
  readonly ferriesUnavailable: string;
  readonly ferry: string;
  readonly scheduled: string;
  readonly ferryPositions: string;
  readonly scheduledFerryPositions: string;
  readonly ferryGone: string;
  readonly weather: Readonly<Record<WeatherKind, string>>;
  readonly daytime: string;
  readonly nighttime: string;
  readonly showSky: string;
  readonly hideSky: string;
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
  readonly follow: string;
  readonly pointNorth: string;
  readonly shareLink: string;
  readonly linkCopied: string;
  readonly findingBus: string;
  readonly routeChanged: string;
  readonly nearbyStations: string;
  readonly showMore: string;
  readonly showLess: string;
  readonly northbound: string;
  readonly southbound: string;
  readonly serviceAlerts: string;
  readonly noAlerts: string;
  readonly alertsUnavailable: string;
  readonly plannedWork: string;
  readonly elevatorOut: string;
  readonly escalatorOut: string;
  readonly expectedBack: string;
  readonly save: string;
  readonly saved: string;
  readonly savedStations: string;
  readonly busStop: string;
  readonly noBuses: string;
  readonly alertMe: string;
  readonly getOffAt: string;
  readonly keepOpen: string;
  readonly cancelAlert: string;
  readonly directions: string;
  readonly chooseStart: string;
  readonly chooseDestination: string;
  readonly yourLocation: string;
  readonly swapPlaces: string;
  readonly noTrips: string;
  readonly walk: string;
  readonly changeTrains: string;
  readonly stops: string;
  readonly estimatedTime: string;
  readonly tripNote: string;
}
