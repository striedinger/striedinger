const roadKinds = ["avenue", "street", "highway", "ramp", "plaza"] as const;
const areaKinds = ["park", "pitch", "playground"] as const;
const pointKinds = ["signal", "subway", "tree"] as const;
const landmarkKinds = ["empire-state", "chrysler"] as const;
const facadeStyles = ["brick", "glass", "stone"] as const;

export type RoadKind = (typeof roadKinds)[number];
export type AreaKind = (typeof areaKinds)[number];
export type PointKind = (typeof pointKinds)[number];
export type LandmarkKind = (typeof landmarkKinds)[number];
export type FacadeStyle = (typeof facadeStyles)[number];

export interface MapBounds {
  readonly minimumX: number;
  readonly maximumX: number;
  readonly minimumZ: number;
  readonly maximumZ: number;
}

export interface MapBuilding {
  readonly outline: readonly number[];
  readonly base: number;
  readonly height: number;
  readonly style: FacadeStyle;
  readonly color: number | null;
  readonly solid: boolean;
  readonly visible: boolean;
}

export interface MapRoad {
  readonly line: readonly number[];
  readonly kind: RoadKind;
  readonly width: number;
  readonly oneway: number;
}

export interface MapArea {
  readonly outline: readonly number[];
  readonly kind: AreaKind;
}

export interface MapPoint {
  readonly kind: PointKind;
  readonly x: number;
  readonly z: number;
}

export interface MapLandmark {
  readonly kind: LandmarkKind;
  readonly x: number;
  readonly z: number;
  readonly height: number;
}

export interface CityMapData {
  readonly bounds: MapBounds;
  readonly land: readonly number[];
  readonly buildings: readonly MapBuilding[];
  readonly roads: readonly MapRoad[];
  readonly areas: readonly MapArea[];
  readonly points: readonly MapPoint[];
  readonly landmarks: readonly MapLandmark[];
}

const magic = 0x4d_4c_47_31;
const formatVersion = 1;
const coordinateScale = 10;
const heightScale = 10;

class ByteWriter {
  private bytes = new Uint8Array(1 << 20);
  private view = new DataView(this.bytes.buffer);
  private offset = 0;

  u8(value: number): void {
    this.reserve(1);
    this.view.setUint8(this.offset, value);
    this.offset += 1;
  }

  i8(value: number): void {
    this.reserve(1);
    this.view.setInt8(this.offset, value);
    this.offset += 1;
  }

  u16(value: number): void {
    this.reserve(2);
    this.view.setUint16(this.offset, Math.max(0, Math.min(65_535, Math.round(value))), true);
    this.offset += 2;
  }

  u32(value: number): void {
    this.reserve(4);
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  f32(value: number): void {
    this.reserve(4);
    this.view.setFloat32(this.offset, value, true);
    this.offset += 4;
  }

  coordinate(value: number): void {
    this.reserve(2);
    const scaled = Math.round(value * coordinateScale);
    this.view.setInt16(this.offset, Math.max(-32_768, Math.min(32_767, scaled)), true);
    this.offset += 2;
  }

  flat(values: readonly number[], wide: boolean): void {
    const count = values.length / 2;
    if (wide) this.u32(count);
    else this.u16(count);
    for (const value of values) this.coordinate(value);
  }

  finish(): Uint8Array {
    return this.bytes.slice(0, this.offset);
  }

  private reserve(size: number): void {
    if (this.offset + size <= this.bytes.length) return;
    const grown = new Uint8Array(Math.max(this.bytes.length * 2, this.offset + size));
    grown.set(this.bytes);
    this.bytes = grown;
    this.view = new DataView(this.bytes.buffer);
  }
}

class ByteReader {
  private readonly view: DataView;
  private offset = 0;

  constructor(view: Readonly<DataView>) {
    this.view = view;
  }

  u8(): number {
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  i8(): number {
    const value = this.view.getInt8(this.offset);
    this.offset += 1;
    return value;
  }

  u16(): number {
    const value = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return value;
  }

  u32(): number {
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  f32(): number {
    const value = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return value;
  }

  coordinate(): number {
    const value = this.view.getInt16(this.offset, true) / coordinateScale;
    this.offset += 2;
    return value;
  }

  flat(wide: boolean): number[] {
    const count = wide ? this.u32() : this.u16();
    const values: number[] = [];
    for (let index = 0; index < count * 2; index += 1) values.push(this.coordinate());
    return values;
  }
}

function kindAt<Kind extends string>(kinds: readonly Kind[], index: number): Kind {
  const kind = kinds[index];
  if (kind === undefined) throw new RangeError(`Unknown map kind ${String(index)}`);
  return kind;
}

export function encodeCityMap(data: CityMapData): Uint8Array {
  const writer = new ByteWriter();
  writer.u32(magic);
  writer.u32(formatVersion);
  writer.f32(data.bounds.minimumX);
  writer.f32(data.bounds.maximumX);
  writer.f32(data.bounds.minimumZ);
  writer.f32(data.bounds.maximumZ);
  writer.flat(data.land, true);
  writer.u32(data.buildings.length);
  for (const building of data.buildings) {
    writer.u16(building.base * heightScale);
    writer.u16(building.height * heightScale);
    writer.u8(facadeStyles.indexOf(building.style));
    writer.u8(
      (building.solid ? 1 : 0) | (building.visible ? 2 : 0) | (building.color === null ? 0 : 4),
    );
    const color = building.color ?? 0;
    writer.u8((color >> 16) & 0xff);
    writer.u8((color >> 8) & 0xff);
    writer.u8(color & 0xff);
    writer.flat(building.outline, false);
  }
  writer.u32(data.roads.length);
  for (const road of data.roads) {
    writer.u8(roadKinds.indexOf(road.kind));
    writer.u8(road.width * 4);
    writer.i8(road.oneway);
    writer.flat(road.line, false);
  }
  writer.u32(data.areas.length);
  for (const area of data.areas) {
    writer.u8(areaKinds.indexOf(area.kind));
    writer.flat(area.outline, false);
  }
  writer.u32(data.points.length);
  for (const point of data.points) {
    writer.u8(pointKinds.indexOf(point.kind));
    writer.coordinate(point.x);
    writer.coordinate(point.z);
  }
  writer.u32(data.landmarks.length);
  for (const landmark of data.landmarks) {
    writer.u8(landmarkKinds.indexOf(landmark.kind));
    writer.coordinate(landmark.x);
    writer.coordinate(landmark.z);
    writer.u16(landmark.height * heightScale);
  }
  return writer.finish();
}

export function decodeCityMap(view: Readonly<DataView>): CityMapData {
  const reader = new ByteReader(view);
  if (reader.u32() !== magic) throw new TypeError("Not a Gridlock city map");
  if (reader.u32() !== formatVersion) throw new TypeError("Unsupported city map version");
  const bounds: MapBounds = {
    minimumX: reader.f32(),
    maximumX: reader.f32(),
    minimumZ: reader.f32(),
    maximumZ: reader.f32(),
  };
  const land = reader.flat(true);
  const buildings: MapBuilding[] = [];
  for (let count = reader.u32(); count > 0; count -= 1) {
    const base = reader.u16() / heightScale;
    const height = reader.u16() / heightScale;
    const style = kindAt(facadeStyles, reader.u8());
    const flags = reader.u8();
    const color = (reader.u8() << 16) | (reader.u8() << 8) | reader.u8();
    buildings.push({
      outline: reader.flat(false),
      base,
      height,
      style,
      color: (flags & 4) === 0 ? null : color,
      solid: (flags & 1) !== 0,
      visible: (flags & 2) !== 0,
    });
  }
  const roads: MapRoad[] = [];
  for (let count = reader.u32(); count > 0; count -= 1) {
    const kind = kindAt(roadKinds, reader.u8());
    const width = reader.u8() / 4;
    const oneway = reader.i8();
    roads.push({ kind, width, oneway, line: reader.flat(false) });
  }
  const areas: MapArea[] = [];
  for (let count = reader.u32(); count > 0; count -= 1) {
    const kind = kindAt(areaKinds, reader.u8());
    areas.push({ kind, outline: reader.flat(false) });
  }
  const points: MapPoint[] = [];
  for (let count = reader.u32(); count > 0; count -= 1) {
    points.push({
      kind: kindAt(pointKinds, reader.u8()),
      x: reader.coordinate(),
      z: reader.coordinate(),
    });
  }
  const landmarks: MapLandmark[] = [];
  for (let count = reader.u32(); count > 0; count -= 1) {
    landmarks.push({
      kind: kindAt(landmarkKinds, reader.u8()),
      x: reader.coordinate(),
      z: reader.coordinate(),
      height: reader.u16() / heightScale,
    });
  }
  return { bounds, land, buildings, roads, areas, points, landmarks };
}
