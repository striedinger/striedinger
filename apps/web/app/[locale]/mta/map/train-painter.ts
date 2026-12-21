import type { Map as MapLibreMap } from "maplibre-gl";

import type { LiveTrain, LineGeometry, MapFeatureCollection } from "./types";

import { getRouteColor, getRouteTextColor } from "../route-colors";
import { trackGeometry } from "./subway-map-data";
import { locateTrain, samplePath, type TrainPosition } from "./train-positions";

interface TrainDrawing {
  readonly train: LiveTrain;
  readonly position: TrainPosition;
}

interface TrainScale {
  readonly width: number;
  readonly carLength: number;
  readonly carGap: number;
  readonly carCount: number;
  readonly trainLength: number;
  readonly trackSpacing: number;
  readonly metersPerPixel: number;
}

interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

const detailedZoom = 13.5;
const realTrainMeters = 155;
const widthStops = [
  [9, 3],
  [11, 4.5],
  [13, 6],
  [14, 8],
  [15, 10],
  [16, 13],
  [17, 18],
  [18, 27],
  [19, 46],
] as const;
const trackSpacingStops = [
  [9, 1.2],
  [13, 3],
  [16, 7],
] as const;

function interpolateZoom(
  stops: ReadonlyArray<readonly [zoom: number, value: number]>,
  zoom: number,
): number {
  const endIndex = stops.findIndex(function isAbove(stop) {
    return stop[0] > zoom;
  });
  const end = stops[endIndex];
  const start = stops[endIndex - 1];
  if (!end) return stops.at(-1)?.[1] ?? 0;
  if (!start) return end[1];
  const ratio = (1.5 ** (zoom - start[0]) - 1) / (1.5 ** (end[0] - start[0]) - 1);
  return start[1] + (end[1] - start[1]) * ratio;
}

function getTrainScale(zoom: number): TrainScale {
  const metersPerPixel = (78_271.5 * Math.cos((40.73 * Math.PI) / 180)) / 2 ** zoom;
  const width = interpolateZoom(widthStops, zoom);
  const isDetailed = zoom >= detailedZoom;
  const carLength = width * 3.2;
  const carGap = isDetailed ? Math.max(1.2, width * 0.12) : 0;
  const carCount = isDetailed
    ? Math.min(8, Math.max(2, Math.round(realTrainMeters / metersPerPixel / carLength)))
    : 1;
  return {
    width,
    carLength,
    carGap,
    carCount,
    trainLength: carCount * carLength + (carCount - 1) * carGap,
    trackSpacing: interpolateZoom(trackSpacingStops, zoom),
    metersPerPixel,
  };
}

function locateVisibleTrains(
  trains: readonly LiveTrain[],
  nowSeconds: number,
  selectedRoute: string | null,
): TrainDrawing[] {
  return trains.flatMap(function toDrawing(train) {
    if (selectedRoute !== null && train.route !== selectedRoute) return [];
    const position = locateTrain(train, nowSeconds, trackGeometry);
    return position ? [{ train, position }] : [];
  });
}

export function createTrainHitAreas(
  trains: readonly LiveTrain[],
  nowSeconds: number,
  selectedRoute: string | null,
  zoom: number,
): MapFeatureCollection<LineGeometry, { id: string }> {
  const scale = getTrainScale(zoom);
  const halfLength = (scale.trainLength * scale.metersPerPixel) / 2;
  return {
    type: "FeatureCollection",
    features: locateVisibleTrains(trains, nowSeconds, selectedRoute).map(function toFeature({
      train,
      position,
    }) {
      return {
        type: "Feature" as const,
        geometry: {
          type: "LineString" as const,
          coordinates: [-1, -0.5, 0, 0.5, 1].flatMap(function toCoordinate(fraction) {
            const point = samplePath(position.path, position.distance + halfLength * fraction);
            return point ? [[point.coordinate[0], point.coordinate[1]] as [number, number]] : [];
          }),
        },
        properties: { id: train.id },
      };
    }),
  };
}

export function createTrainPainter<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
): {
  readonly paint: (
    trains: readonly LiveTrain[],
    nowSeconds: number,
    selectedRoute: string | null,
    selectedTrainId: string | null,
  ) => void;
  readonly remove: () => void;
} {
  const canvas = document.createElement("canvas");
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  map.getCanvasContainer().append(canvas);
  const context = canvas.getContext("2d");

  function prepareCanvas(): { width: number; height: number } {
    const { clientWidth: width, clientHeight: height } = map.getCanvas();
    const ratio = window.devicePixelRatio;
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    context?.clearRect(0, 0, width, height);
    return { width, height };
  }

  function projectAlongTrain(
    position: TrainPosition,
    pixelsAhead: number,
    scale: TrainScale,
  ): ScreenPoint {
    const point =
      samplePath(position.path, position.distance + pixelsAhead * scale.metersPerPixel) ?? position;
    const screen = map.project([point.coordinate[0], point.coordinate[1]]);
    const radians = (point.bearing * Math.PI) / 180;
    const shift = point.trackOffset * scale.trackSpacing + scale.width * 0.6;
    return { x: screen.x + Math.cos(radians) * shift, y: screen.y + Math.sin(radians) * shift };
  }

  function strokeTrain(points: readonly ScreenPoint[], width: number, color: string) {
    if (!context) return;
    context.beginPath();
    for (const point of points) context.lineTo(point.x, point.y);
    context.lineWidth = width;
    context.strokeStyle = color;
    context.stroke();
  }

  function fillBox<FillType extends string | CanvasGradient>(
    box: readonly [left: number, top: number, width: number, height: number],
    radii: number | readonly number[],
    fill: Readonly<FillType>,
  ) {
    if (!context) return;
    context.beginPath();
    context.roundRect(...box, typeof radii === "number" ? radii : [...radii]);
    Object.assign(context, { fillStyle: fill });
    context.fill();
  }

  function paintCar(color: string, scale: TrainScale, isFirst: boolean, isLast: boolean) {
    if (!context) return;
    const { width, carLength } = scale;
    const left = -width / 2;
    const top = -carLength / 2;
    const front = width * (isFirst ? 0.36 : 0.12);
    const back = width * (isLast ? 0.24 : 0.12);
    const radii = [front, front, back, back];
    fillBox([left - 1.6, top - 1.6, width + 3.2, carLength + 3.2], radii, "rgb(0 0 0 / 0.2)");
    fillBox([left - 0.8, top - 0.8, width + 1.6, carLength + 1.6], radii, "#ffffff");
    fillBox([left, top, width, carLength], radii, color);

    const inset = width * 0.17;
    const roofTop = top + (isFirst ? width * 0.52 : width * 0.1);
    const roofBottom = carLength / 2 - width * (isLast ? 0.24 : 0.1);
    const steel = context.createLinearGradient(left + inset, 0, -left - inset, 0);
    steel.addColorStop(0, "#b4bac2");
    steel.addColorStop(0.35, "#f4f6f8");
    steel.addColorStop(0.65, "#eceff2");
    steel.addColorStop(1, "#a9b0b9");
    const roof = [left + inset, roofTop, width - inset * 2, roofBottom - roofTop] as const;
    context.globalAlpha = Math.min(1, Math.max(0, (width - 10) / 2.5));
    fillBox(roof, width * 0.08, steel);
    context.globalAlpha = 1;

    if (isFirst) {
      fillBox(
        [left + width * 0.14, top + width * 0.13, width * 0.72, width * 0.27],
        [width * 0.2, width * 0.2, width * 0.05, width * 0.05],
        "#1d2733",
      );
    }
    if (width < 12) {
      fillBox(
        [-width * 0.09, roofTop, width * 0.18, roofBottom - roofTop],
        0,
        "rgb(255 255 255 / 0.35)",
      );
      return;
    }
    for (const center of [-0.2, 0.26]) {
      const unitTop = carLength * center - width * 0.24;
      fillBox([-width * 0.19, unitTop, width * 0.38, width * 0.48], width * 0.05, "#8f979f");
      for (const line of [0.12, 0.24, 0.36])
        fillBox([-width * 0.14, unitTop + width * line, width * 0.28, width * 0.03], 0, "#6d757d");
    }
    for (const side of [-1, 1]) {
      const lightLeft = side * width * 0.33 - width * 0.07;
      if (isFirst)
        fillBox(
          [lightLeft, top + width * 0.02, width * 0.14, width * 0.08],
          width * 0.04,
          "#fff4c4",
        );
      if (isLast)
        fillBox(
          [lightLeft, -top - width * 0.11, width * 0.14, width * 0.08],
          width * 0.04,
          "#ff453a",
        );
    }
  }

  function paintBullet(train: LiveTrain, center: ScreenPoint, scale: TrainScale) {
    if (!context) return;
    const radius = Math.max(7, scale.width * 0.46);
    context.beginPath();
    context.arc(center.x, center.y, radius + 1.2, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.fillStyle = getRouteColor(train.route);
    context.fill();
    context.fillStyle = getRouteTextColor(train.route);
    context.font = `700 ${radius * (train.route.length > 1 ? 1.05 : 1.4)}px Helvetica, Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    const metrics = context.measureText(train.route);
    context.fillText(
      train.route,
      center.x,
      center.y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    );
  }

  function paintTrain({ train, position }: TrainDrawing, scale: TrainScale, isSelected: boolean) {
    if (!context) return;
    const color = getRouteColor(train.route);
    const halfLength = scale.trainLength / 2;
    const spine = [-1, -0.5, 0, 0.5, 1].map(function toSpinePoint(fraction) {
      return projectAlongTrain(position, halfLength * fraction, scale);
    });
    context.lineJoin = "round";
    context.lineCap = "round";
    if (isSelected) {
      context.globalAlpha = 0.3;
      strokeTrain(spine, scale.width + 14, color);
      context.globalAlpha = 1;
    }
    if (scale.carCount === 1) {
      const capsule = [-1, 0, 1].map(function toCapsulePoint(fraction) {
        return projectAlongTrain(position, (halfLength - scale.width / 2) * fraction, scale);
      });
      strokeTrain(capsule, scale.width + 2.4, "#ffffff");
      strokeTrain(capsule, scale.width, color);
      return;
    }
    context.lineCap = "butt";
    strokeTrain(spine, scale.width * 0.4, "#33373d");
    const bulletCar = Math.floor(scale.carCount / 2);
    let bulletCenter: ScreenPoint | null = null;
    for (let car = 0; car < scale.carCount; car += 1) {
      const carFront = halfLength - car * (scale.carLength + scale.carGap);
      const lead = projectAlongTrain(position, carFront - scale.carLength * 0.15, scale);
      const rear = projectAlongTrain(position, carFront - scale.carLength * 0.85, scale);
      const center = { x: (lead.x + rear.x) / 2, y: (lead.y + rear.y) / 2 };
      context.save();
      context.translate(center.x, center.y);
      context.rotate(Math.atan2(lead.x - rear.x, rear.y - lead.y));
      paintCar(color, scale, car === 0, car === scale.carCount - 1);
      context.restore();
      if (car === bulletCar) bulletCenter = center;
    }
    if (bulletCenter) paintBullet(train, bulletCenter, scale);
  }

  return {
    paint(trains, nowSeconds, selectedRoute, selectedTrainId) {
      const size = prepareCanvas();
      const scale = getTrainScale(map.getZoom());
      const margin = scale.trainLength;
      const drawings = locateVisibleTrains(trains, nowSeconds, selectedRoute).filter(
        function isOnScreen({ position }) {
          const { x, y } = projectAlongTrain(position, 0, scale);
          return x > -margin && y > -margin && x < size.width + margin && y < size.height + margin;
        },
      );
      for (const drawing of drawings)
        if (drawing.train.id !== selectedTrainId) paintTrain(drawing, scale, false);
      for (const drawing of drawings)
        if (drawing.train.id === selectedTrainId) paintTrain(drawing, scale, true);
    },
    remove() {
      canvas.remove();
    },
  };
}
