import type { TrackSegment } from "./types";

import { toLocalPoint, type LocalBounds, type LocalPoint } from "./local-space";
import { trackLayout, trackSegments } from "./subway-map-data";
import { smoothStep } from "./train-placement";

const trackVertexSize = 7;
export const carVertexSize = 7;

const trackStepMeters = 20;
const platformHalfMeters = 82;
const carProfile = [
  [0.44, 0.04],
  [0.5, 0.16],
  [0.5, 0.8],
  [0.47, 0.95],
  [0.38, 1.07],
  [0.2, 1.13],
  [0, 1.15],
  [-0.2, 1.13],
  [-0.38, 1.07],
  [-0.47, 0.95],
  [-0.5, 0.8],
  [-0.5, 0.16],
  [-0.44, 0.04],
] as const;

export interface TrackRange {
  readonly first: number;
  readonly count: number;
  readonly bounds: LocalBounds;
}

interface TrackSample {
  readonly center: LocalPoint;
  readonly along: number;
}

function resamplePath(path: readonly LocalPoint[]): TrackSample[] {
  const samples: TrackSample[] = [];
  let along = 0;
  for (const [index, end] of path.entries()) {
    const start = path[index - 1];
    if (!start) continue;
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (length === 0) continue;
    const steps = Math.max(1, Math.ceil(length / trackStepMeters));
    for (let step = samples.length === 0 ? 0 : 1; step <= steps; step += 1) {
      const ratio = step / steps;
      samples.push({
        center: [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio],
        along: along + length * ratio,
      });
    }
    along += length;
  }
  return samples;
}

export function createTrackMesh(): {
  readonly vertices: Float32Array<ArrayBuffer>;
  readonly ranges: readonly TrackRange[];
} {
  const vertices: number[] = [];
  const ranges: TrackRange[] = [];

  function addRibbon(
    samples: readonly TrackSample[],
    normals: readonly LocalPoint[],
    lane: number,
    isIncluded: (along: number) => boolean,
  ) {
    for (const [index, end] of samples.entries()) {
      const start = samples[index - 1];
      const startNormal = normals[index - 1];
      const endNormal = normals[index];
      if (!start || !startNormal || !endNormal) continue;
      if (!isIncluded((start.along + end.along) / 2)) continue;
      for (const [sample, normal, side] of [
        [start, startNormal, -1],
        [start, startNormal, 1],
        [end, endNormal, -1],
        [end, endNormal, -1],
        [start, startNormal, 1],
        [end, endNormal, 1],
      ] as const)
        vertices.push(...sample.center, ...normal, sample.along, lane, side);
    }
  }

  function addSegment(segment: TrackSegment) {
    const first = vertices.length / trackVertexSize;
    const samples = resamplePath(segment.path.map(toLocalPoint));
    const length = samples.at(-1)?.along ?? 0;
    const normals = samples.map(function toNormal(_, index): LocalPoint {
      const start = samples[Math.max(0, index - 1)]?.center ?? [0, 0];
      const end = samples[Math.min(samples.length - 1, index + 1)]?.center ?? [0, 0];
      const reach = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
      return [-(end[1] - start[1]) / reach, (end[0] - start[0]) / reach];
    });
    const hasOuterTracks = trackLayout.localKeys.has(segment.key);
    const reach = Math.min(platformHalfMeters, length * 0.4);
    for (const direction of [-1, 1]) {
      for (const lane of hasOuterTracks ? [1, 2] : [1])
        addRibbon(samples, normals, lane * direction, function includeAll() {
          return true;
        });
      addRibbon(
        samples,
        normals,
        (hasOuterTracks ? 4 : 3) * direction,
        function isAtPlatform(along) {
          return along < reach || along > length - reach;
        },
      );
    }
    const eastings = samples.map(function readEasting(sample) {
      return sample.center[0];
    });
    const southings = samples.map(function readSouthing(sample) {
      return sample.center[1];
    });
    ranges.push({
      first,
      count: vertices.length / trackVertexSize - first,
      bounds: {
        west: Math.min(...eastings),
        east: Math.max(...eastings),
        north: Math.min(...southings),
        south: Math.max(...southings),
      },
    });
  }

  for (const segment of trackSegments)
    if (!trackLayout.expressKeys.has(segment.key)) addSegment(segment);
  return { vertices: new Float32Array(vertices), ranges };
}

export function createCarMesh(): Float32Array<ArrayBuffer> {
  const vertices: number[] = [];
  const normals = carProfile.map(function toNormal(point, index) {
    const before = carProfile[Math.max(0, index - 1)] ?? point;
    const after = carProfile[Math.min(carProfile.length - 1, index + 1)] ?? point;
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    return [(after[1] - before[1]) / length, -(after[0] - before[0]) / length] as const;
  });
  const rows = [-0.5, -0.3, 0.3, 0.5];
  for (const [index, end] of carProfile.entries()) {
    const start = carProfile[index - 1];
    const startNormal = normals[index - 1];
    const endNormal = normals[index];
    if (!start || !startNormal || !endNormal) continue;
    for (const [rowIndex, front] of rows.entries()) {
      const back = rows[rowIndex - 1];
      if (back === undefined) continue;
      for (const [point, normal, y] of [
        [start, startNormal, back],
        [end, endNormal, back],
        [start, startNormal, front],
        [start, startNormal, front],
        [end, endNormal, back],
        [end, endNormal, front],
      ] as const)
        vertices.push(point[0], y, point[1], 0, normal[0], 0, normal[1]);
    }
    for (const cap of [-1, 1]) {
      const middle = [0, 0.44] as const;
      for (const point of [start, end, middle])
        vertices.push(point[0], cap * 0.5, point[1], cap, 0, cap, 0);
    }
  }
  return new Float32Array(vertices);
}

export function getTrackOpacity(zoom: number): number {
  return smoothStep(15.8, 16.6, zoom);
}
