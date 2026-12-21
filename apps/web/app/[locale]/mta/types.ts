export interface MtaLabels {
  readonly cancel: string;
  readonly clearText: string;
  readonly title: string;
  readonly description: string;
  readonly locationLabel: string;
  readonly locationPlaceholder: string;
  readonly useLocation: string;
  readonly locating: string;
  readonly search: string;
  readonly nearbyStops: string;
  readonly updated: string;
  readonly refreshes: string;
  readonly refresh: string;
  readonly direction: string;
  readonly minutes: string;
  readonly now: string;
  readonly walk: string;
  readonly locationError: string;
  readonly searchHint: string;
  readonly searchError: string;
  readonly arrivalError: string;
  readonly noArrivals: string;
  readonly filterByTrain: string;
  readonly allTrains: string;
  readonly previousTrains: string;
  readonly nextTrains: string;
  readonly currentLocation: string;
  readonly northbound: string;
  readonly southbound: string;
  readonly service: string;
  readonly attribution: string;
  readonly liveMap: string;
}

export interface Coordinates {
  readonly latitude: number;
  readonly longitude: number;
}

export interface InitialMtaState {
  readonly coordinates: Coordinates;
  readonly locationName: string;
  readonly selectedRoute: string | null;
}

export interface LiveStation {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly routes: readonly string[];
  readonly distance: number;
  readonly arrivals: Array<{
    readonly route: string;
    readonly direction: string;
    readonly destination: string;
    readonly minutes: number;
    readonly arrivalAt: string;
  }>;
}
