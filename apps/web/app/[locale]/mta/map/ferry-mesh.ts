type HullPoint = readonly [across: number, along: number];

const nycKind = 0;
const statenIslandKind = 1;
const hullPart = 0;
const cabinPart = 1;
const wheelhousePart = 2;
const funnelPart = 3;

const pointedHull: readonly HullPoint[] = [
  [0, 0.5],
  [0.16, 0.44],
  [0.33, 0.33],
  [0.45, 0.18],
  [0.5, 0],
  [0.5, -0.44],
  [0.44, -0.5],
];
const doubleEndedHull: readonly HullPoint[] = [
  [0.1, 0.5],
  [0.26, 0.47],
  [0.41, 0.38],
  [0.5, 0.24],
  [0.5, -0.24],
  [0.41, -0.38],
  [0.26, -0.47],
  [0.1, -0.5],
];

function mirrorOutline(side: readonly HullPoint[]): HullPoint[] {
  return [
    ...side,
    ...side.toReversed().map(function mirror(point): HullPoint {
      return [-point[0], point[1]];
    }),
  ];
}

function createBox(width: number, front: number, back: number, taper: number): HullPoint[] {
  return mirrorOutline([
    [width / 2 - taper, front],
    [width / 2, front - taper * 0.5],
    [width / 2, back],
  ]);
}

export function createFerryMesh(): Float32Array<ArrayBuffer> {
  const vertices: number[] = [];

  function addVolume(
    outline: readonly HullPoint[],
    bottom: number,
    top: number,
    part: number,
    kind: number,
    flare = 1,
  ) {
    const material = kind * 4 + part;
    const ends = outline.map(function readAlong(point) {
      return point[1];
    });
    const middle = (Math.max(...ends) + Math.min(...ends)) / 2;
    for (const [index, end] of outline.entries()) {
      const start = outline.at(index - 1) ?? end;
      const aspect = kind === statenIslandKind ? 4.4 : 3.1;
      const deltaX = end[0] - start[0];
      const deltaY = (end[1] - start[1]) * aspect;
      const length = Math.hypot(deltaX, deltaY);
      if (length === 0) continue;
      for (const [point, height, scale] of [
        [start, bottom, flare],
        [end, bottom, flare],
        [start, top, 1],
        [start, top, 1],
        [end, bottom, flare],
        [end, top, 1],
      ] as const)
        vertices.push(
          point[0] * scale,
          point[1] * scale,
          height,
          material,
          -deltaY / length,
          deltaX / length,
          0,
        );
      for (const point of [start, end, [0, middle] as const])
        vertices.push(point[0], point[1], top, material, 0, 0, 1);
    }
  }

  addVolume(mirrorOutline(pointedHull), 0, 0.32, hullPart, nycKind, 0.86);
  addVolume(createBox(0.84, 0.24, -0.42, 0.1), 0.32, 0.62, cabinPart, nycKind);
  addVolume(createBox(0.5, 0.17, 0, 0.08), 0.62, 0.9, wheelhousePart, nycKind);
  addVolume(createBox(0.1, -0.05, -0.09, 0.02), 0.62, 1.12, funnelPart, nycKind);

  addVolume(mirrorOutline(doubleEndedHull), 0, 0.26, hullPart, statenIslandKind, 0.9);
  addVolume(createBox(0.92, 0.36, -0.36, 0.12), 0.26, 0.56, cabinPart, statenIslandKind);
  addVolume(createBox(0.78, 0.29, -0.29, 0.1), 0.56, 0.8, cabinPart, statenIslandKind);
  addVolume(createBox(0.38, 0.27, 0.19, 0.06), 0.8, 1, wheelhousePart, statenIslandKind);
  addVolume(createBox(0.38, -0.19, -0.27, 0.06), 0.8, 1, wheelhousePart, statenIslandKind);
  addVolume(createBox(0.2, 0.04, -0.04, 0.04), 0.8, 1.2, funnelPart, statenIslandKind);
  return new Float32Array(vertices);
}
