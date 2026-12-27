import type { Metadata } from "next";
import type * as React from "react";

import { connection } from "next/server";
import { preconnect } from "react-dom";

import type { SubwayMapLabels } from "./types";

import { JsonLd } from "../../../../components/json-ld";
import { getLiveTrains } from "../../../../lib/mta/live-trains";
import { encodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { createPageMetadata, createWebApplicationStructuredData } from "../../../../lib/seo";
import { getMtaTranslator } from "../../../../messages/mta/get-translator";
import { getRequestLocale } from "../../../get-request-locale";
import { SubwayMapScreen } from "./subway-map-screen";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getMtaTranslator(locale);
  return createPageMetadata({
    title: translate("Live NYC Subway Map"),
    description: translate(
      "Watch every NYC subway train move across a live map and check departures from any station.",
    ),
    locale,
    path: "/mta/map",
  });
}

async function loadLiveTrains(): Promise<string | null> {
  await connection();
  try {
    return encodeSnapshot(await getLiveTrains());
  } catch {
    return null;
  }
}

export default async function SubwayMapPage(): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const translate = await getMtaTranslator(locale);
  const labels: SubwayMapLabels = {
    title: translate("Live subway map"),
    searchPlaceholder: translate("Search subway stations"),
    backToArrivals: translate("Back to arrivals list"),
    clearSearch: translate("Clear search"),
    noResults: translate("No stations found"),
    allLines: translate("All lines"),
    showLine: translate("Show line"),
    zoomIn: translate("Zoom in"),
    zoomOut: translate("Zoom out"),
    view3d: translate("Switch to 3D view"),
    view2d: translate("Switch to 2D view"),
    showBuses: translate("Show buses"),
    hideBuses: translate("Hide buses"),
    busesInView: translate("Buses in view"),
    zoomForBuses: translate("Zoom in to see buses"),
    busesUnavailable: translate("Live bus data is temporarily unavailable."),
    bus: translate("Bus"),
    nextStop: translate("Next stop"),
    busPositions: translate("Bus positions come from GPS and can be up to a minute old."),
    busGone: translate("This bus is no longer reporting its position."),
    showFerries: translate("Show ferries"),
    hideFerries: translate("Hide ferries"),
    ferriesRunning: translate("Ferries running"),
    ferriesUnavailable: translate("Ferry data is temporarily unavailable."),
    ferry: translate("Ferry"),
    scheduled: translate("Scheduled"),
    ferryPositions: translate("Ferry positions come from GPS."),
    scheduledFerryPositions: translate(
      "The Staten Island Ferry's position is estimated from its timetable.",
    ),
    ferryGone: translate("This ferry is no longer running."),
    weather: {
      clear: translate("Clear"),
      partlyCloudy: translate("Partly cloudy"),
      cloudy: translate("Cloudy"),
      fog: translate("Fog"),
      lightRain: translate("Light rain"),
      rain: translate("Rain"),
      heavyRain: translate("Heavy rain"),
      snow: translate("Snow"),
      thunderstorm: translate("Thunderstorm"),
    },
    daytime: translate("Daytime"),
    nighttime: translate("Nighttime"),
    showSky: translate("Show time of day and weather"),
    hideSky: translate("Hide time of day and weather"),
    showLocation: translate("Show your location"),
    locating: translate("Finding your location"),
    locationError: translate("We couldn't access your location."),
    subwayStation: translate("Subway station"),
    departures: translate("Departures"),
    noDepartures: translate("No departures reported right now."),
    loadingDepartures: translate("Loading departures"),
    toward: translate("Toward"),
    minutes: translate("min"),
    now: translate("Now"),
    close: translate("Close"),
    nextStops: translate("Next stops"),
    line: translate("Line"),
    trainsRunning: translate("trains running"),
    live: translate("Live"),
    updated: translate("Updated"),
    liveUnavailable: translate("Live train data is temporarily unavailable."),
    partialData: translate("Some lines may be missing live data."),
    estimatedPositions: translate("Train positions are estimated from MTA arrival predictions."),
    trainGone: translate("This train is no longer reporting its position."),
    nearbyArrivals: translate("Nearby arrivals"),
    centerOnMap: translate("Center on map"),
    follow: translate("Follow"),
    pointNorth: translate("Point north"),
    shareLink: translate("Share link"),
    linkCopied: translate("Link copied"),
    findingBus: translate("Finding this bus"),
    routeChanged: translate("This vehicle has changed route since the link was made."),
    nearbyStations: translate("Nearby stations"),
    showMore: translate("Show more"),
    showLess: translate("Show less"),
    northbound: translate("Northbound"),
    southbound: translate("Southbound"),
    serviceAlerts: translate("Service alerts"),
    noAlerts: translate("No service alerts right now."),
    alertsUnavailable: translate("Service alerts are temporarily unavailable."),
    plannedWork: translate("Planned work"),
    elevatorOut: translate("Elevator out of service"),
    escalatorOut: translate("Escalator out of service"),
    expectedBack: translate("Expected back"),
    save: translate("Save"),
    saved: translate("Saved"),
    savedStations: translate("Saved stations"),
    busStop: translate("Bus stop"),
    noBuses: translate("No buses expected right now."),
    alertMe: translate("Alert me before this stop"),
    getOffAt: translate("Get off at"),
    keepOpen: translate("Keep this page open"),
    cancelAlert: translate("Cancel alert"),
    directions: translate("Directions"),
    chooseStart: translate("Starting point"),
    chooseDestination: translate("Destination"),
    yourLocation: translate("Your location"),
    swapPlaces: translate("Swap start and destination"),
    noTrips: translate(
      "No train route found. Trips between Staten Island and the rest of the city need the ferry, which isn't included yet.",
    ),
    walk: translate("Walk"),
    changeTrains: translate("Change trains"),
    stops: translate("stops"),
    estimatedTime: translate("Estimated time"),
    tripNote: translate("Trips use live train predictions. Walking times are approximate."),
  };
  const structuredData = createWebApplicationStructuredData({
    name: translate("Live NYC Subway Map"),
    description: translate(
      "Watch every NYC subway train move across a live map and check departures from any station.",
    ),
    applicationCategory: "TravelApplication",
    browserRequirements: "Requires JavaScript and WebGL",
    featureList: [labels.title, labels.departures, labels.nextStops, labels.showLocation],
    locale,
    path: "/mta/map",
  });

  preconnect("https://tiles.openfreemap.org", { crossOrigin: "anonymous" });

  return (
    <>
      <h1 className="sr-only">{labels.title}</h1>
      <JsonLd value={structuredData} />
      <SubwayMapScreen labels={labels} locale={locale} snapshotTextPromise={loadLiveTrains()} />
    </>
  );
}
