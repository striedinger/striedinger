import type { CityMap, RoadExit, RoadSample, RoadSpot } from "./city-map";

function closestAlong(
  points: readonly number[],
  distances: readonly number[],
  x: number,
  z: number,
): { readonly along: number; readonly offset: number } {
  let bestAlong = 0;
  let bestOffset = Infinity;
  for (let index = 0; index + 3 < points.length; index += 2) {
    const startX = points[index] ?? 0;
    const startZ = points[index + 1] ?? 0;
    const deltaX = (points[index + 2] ?? 0) - startX;
    const deltaZ = (points[index + 3] ?? 0) - startZ;
    const lengthSquared = deltaX * deltaX + deltaZ * deltaZ;
    const amount =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - startX) * deltaX + (z - startZ) * deltaZ) / lengthSquared));
    const closestX = startX + deltaX * amount;
    const closestZ = startZ + deltaZ * amount;
    const offset = Math.hypot(x - closestX, z - closestZ);
    if (offset >= bestOffset) continue;
    bestOffset = offset;
    bestAlong = (distances[index / 2] ?? 0) + Math.sqrt(lengthSquared) * amount;
  }
  return { along: bestAlong, offset: bestOffset };
}

export class RoadRoute {
  private readonly map: CityMap;
  private readonly random: () => number;
  edge: number;
  forward: boolean;
  distance: number;
  private next: RoadExit;

  constructor(map: CityMap, random: () => number, spot: RoadSpot) {
    this.map = map;
    this.random = random;
    this.edge = spot.edge;
    this.forward = spot.forward;
    this.distance = spot.distance;
    this.next = this.chooseExit();
  }

  get length(): number {
    return this.map.edges[this.edge]?.length ?? 0;
  }

  get halfWidth(): number {
    return this.map.edges[this.edge]?.halfWidth ?? 4;
  }

  get twoWay(): boolean {
    return this.map.edges[this.edge]?.oneway === 0;
  }

  get remaining(): number {
    return this.length - this.distance;
  }

  get turnAhead(): number {
    const end = this.map.sampleEdge(this.edge, this.length, this.forward);
    const start = this.map.sampleEdge(this.next.edge, 0, this.next.forward);
    const cross = end.directionX * start.directionZ - end.directionZ * start.directionX;
    const dot = end.directionX * start.directionX + end.directionZ * start.directionZ;
    return Math.atan2(cross, dot);
  }

  reset(spot: RoadSpot): void {
    this.edge = spot.edge;
    this.forward = spot.forward;
    this.distance = spot.distance;
    this.next = this.chooseExit();
  }

  here(): RoadSample {
    return this.map.sampleEdge(this.edge, this.distance, this.forward);
  }

  ahead(amount: number): RoadSample {
    const beyond = this.distance + amount - this.length;
    if (beyond <= 0) return this.map.sampleEdge(this.edge, this.distance + amount, this.forward);
    return this.map.sampleEdge(this.next.edge, beyond, this.next.forward);
  }

  advance(amount: number): void {
    this.distance += amount;
    let guard = 0;
    while (this.distance >= this.length && guard < 8) {
      this.distance -= this.length;
      this.enterNext();
      guard += 1;
    }
  }

  track(x: number, z: number): number {
    const edge = this.map.edges[this.edge];
    if (edge === undefined) return Infinity;
    const { along, offset } = closestAlong(edge.points, edge.distances, x, z);
    this.distance = this.forward ? along : edge.length - along;
    if (this.remaining < 1.5) {
      this.enterNext();
      return this.track(x, z);
    }
    return offset;
  }

  private enterNext(): void {
    this.edge = this.next.edge;
    this.forward = this.next.forward;
    this.distance = 0;
    this.next = this.chooseExit();
  }

  private chooseExit(): RoadExit {
    const edge = this.map.edges[this.edge];
    const reverse: RoadExit = { edge: this.edge, forward: !this.forward };
    if (edge === undefined) return reverse;
    const node = this.map.nodes[this.forward ? edge.to : edge.from];
    const end = this.map.sampleEdge(this.edge, edge.length, this.forward);
    const options: RoadExit[] = [];
    const weights: number[] = [];
    let turnBack: RoadExit | null = null;
    for (const exit of node?.exits ?? []) {
      if (exit.edge === this.edge) continue;
      const start = this.map.sampleEdge(exit.edge, 0, exit.forward);
      const straightness = end.directionX * start.directionX + end.directionZ * start.directionZ;
      if (straightness < -0.6) {
        turnBack = exit;
        continue;
      }
      options.push(exit);
      weights.push(0.6 + Math.max(0, straightness) * 2.4);
    }
    if (options.length === 0) return turnBack ?? reverse;
    let total = 0;
    for (const weight of weights) total += weight;
    let roll = this.random() * total;
    for (const [index, option] of options.entries()) {
      roll -= weights[index] ?? 0;
      if (roll <= 0) return option;
    }
    return options.at(-1) ?? reverse;
  }
}
