export interface SunPosition {
  readonly altitude: number;
  readonly azimuth: number;
}

const newYorkLatitude = 40.73;
const newYorkLongitude = -73.96;
const secondsPerDay = 86_400;
const epochDays = 10_957.5;
const degree = Math.PI / 180;

export function getSunPosition(unixSeconds: number): SunPosition {
  const days = unixSeconds / secondsPerDay - epochDays;
  const anomaly = (357.529 + 0.985_600_28 * days) * degree;
  const longitude =
    (280.459 + 0.985_647_36 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) *
    degree;
  const tilt = 23.439 * degree;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const siderealDegrees = (18.697_374_558 + 24.065_709_824_419_08 * days) * 15;
  const hourAngle = (siderealDegrees + newYorkLongitude) * degree - ascension;
  const latitude = newYorkLatitude * degree;
  const altitude = Math.asin(
    Math.sin(latitude) * Math.sin(declination) +
      Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuth = Math.atan2(
    -Math.sin(hourAngle),
    Math.tan(declination) * Math.cos(latitude) - Math.sin(latitude) * Math.cos(hourAngle),
  );
  return { altitude: altitude / degree, azimuth: (azimuth / degree + 360) % 360 };
}
