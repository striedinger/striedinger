type PolylinePoint = readonly [longitude: number, latitude: number];

const precision = 100_000;
const characterOffset = 63;
const chunkSize = 32;

function encodeNumber(value: number): string {
  let remaining = value < 0 ? -value * 2 - 1 : value * 2;
  let text = "";
  while (remaining >= chunkSize) {
    text += String.fromCodePoint(chunkSize + (remaining % chunkSize) + characterOffset);
    remaining = Math.floor(remaining / chunkSize);
  }
  return text + String.fromCodePoint(remaining + characterOffset);
}

export function encodePolyline(points: readonly PolylinePoint[]): string {
  let text = "";
  let previousLongitude = 0;
  let previousLatitude = 0;
  for (const point of points) {
    const longitude = Math.round(point[0] * precision);
    const latitude = Math.round(point[1] * precision);
    text += encodeNumber(longitude - previousLongitude) + encodeNumber(latitude - previousLatitude);
    previousLongitude = longitude;
    previousLatitude = latitude;
  }
  return text;
}

export function decodePolyline(text: string): PolylinePoint[] {
  const values: number[] = [];
  let value = 0;
  let scale = 1;
  for (const character of text) {
    const chunk = (character.codePointAt(0) ?? characterOffset) - characterOffset;
    value += (chunk % chunkSize) * scale;
    if (chunk >= chunkSize) {
      scale *= chunkSize;
      continue;
    }
    values.push(value % 2 === 1 ? -(value + 1) / 2 : value / 2);
    value = 0;
    scale = 1;
  }
  const points: PolylinePoint[] = [];
  let longitude = 0;
  let latitude = 0;
  for (let index = 0; index + 1 < values.length; index += 2) {
    longitude += values[index] ?? 0;
    latitude += values[index + 1] ?? 0;
    points.push([longitude / precision, latitude / precision]);
  }
  return points;
}
