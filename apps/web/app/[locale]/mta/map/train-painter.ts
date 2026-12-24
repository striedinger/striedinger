import type { Map as MapLibreMap } from "maplibre-gl";

import type { TrainScale } from "./train-placement";
import type { SimulatedTrain } from "./train-simulator";

import { getRouteColor, getRouteTextColor } from "../route-colors";
import { toCoordinate } from "./local-space";
import { getTrainShape, placeOnTrack } from "./train-placement";

interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export function createTrainPainter<MapType extends MapLibreMap>(
  map: Readonly<MapType>,
): {
  readonly paint: (
    trains: readonly SimulatedTrain[],
    scale: TrainScale,
    selectedTrainId: string | null,
  ) => void;
  readonly remove: () => void;
} {
  const canvas = document.createElement("canvas");
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  map.getCanvasContainer().append(canvas);
  const context = canvas.getContext("2d");

  function prepareCanvas() {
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
  }

  function projectOnTrack(
    train: SimulatedTrain,
    metersAhead: number,
    scale: TrainScale,
  ): ScreenPoint | null {
    const point = placeOnTrack(train, metersAhead, scale);
    return point ? map.project(toCoordinate(point)) : null;
  }

  function paintDash(train: SimulatedTrain, scale: TrainScale, isSelected: boolean) {
    if (!context) return;
    const color = getRouteColor(train.train.route);
    const reach = (getTrainShape(train.train.route, scale).lengthMeters - scale.widthMeters) / 2;
    context.beginPath();
    for (const fraction of [-1, 0, 1]) {
      const point = projectOnTrack(train, reach * fraction, scale);
      if (point) context.lineTo(point.x, point.y);
    }
    context.lineCap = "round";
    context.lineJoin = "round";
    if (isSelected) {
      context.globalAlpha = 0.3;
      context.lineWidth = scale.width + 14;
      context.strokeStyle = color;
      context.stroke();
      context.globalAlpha = 1;
    }
    context.lineWidth = scale.width + 2.4;
    context.strokeStyle = "#ffffff";
    context.stroke();
    context.lineWidth = scale.width;
    context.strokeStyle = color;
    context.stroke();
  }

  function paintBullet(train: SimulatedTrain, scale: TrainScale) {
    if (!context) return;
    const { route } = train.train;
    const shape = getTrainShape(route, scale);
    const carIndex = Math.floor(shape.carCount / 2);
    const center = projectOnTrack(
      train,
      (shape.lengthMeters - shape.carMeters) / 2 - carIndex * shape.carPitchMeters,
      scale,
    );
    if (!center) return;
    const lift = Math.sin((map.getPitch() * Math.PI) / 180) * scale.width * 1.9;
    const radius = Math.max(7, scale.width * 0.5);
    const y = center.y - lift;
    context.beginPath();
    context.arc(center.x, y, radius + 1.3, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.beginPath();
    context.arc(center.x, y, radius, 0, Math.PI * 2);
    context.fillStyle = getRouteColor(route);
    context.fill();
    context.fillStyle = getRouteTextColor(route);
    context.font = `700 ${radius * (route.length > 1 ? 1.05 : 1.4)}px Helvetica, Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    const metrics = context.measureText(route);
    context.fillText(
      route,
      center.x,
      y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    );
  }

  return {
    paint(trains, scale, selectedTrainId) {
      prepareCanvas();
      const ordered = trains.toSorted(function bySelection(first, second) {
        return (
          Number(first.train.id === selectedTrainId) - Number(second.train.id === selectedTrainId)
        );
      });
      for (const train of ordered) {
        if (scale.isDetailed) paintBullet(train, scale);
        else paintDash(train, scale, train.train.id === selectedTrainId);
      }
    },
    remove() {
      canvas.remove();
    },
  };
}
