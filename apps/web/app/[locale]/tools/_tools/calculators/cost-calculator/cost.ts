const usGallonLiters = 3.785_411_784;
const imperialGallonLiters = 4.546_09;
const mileKilometers = 1.609_344;

export type EfficiencyUnit = "l100km" | "kml" | "mpg-us" | "mpg-uk";
export type DistanceUnit = "km" | "mi";
export type VolumeUnit = "l" | "us-gal" | "uk-gal";

const volumeUnitLiters: Readonly<Record<VolumeUnit, number>> = {
  l: 1,
  "us-gal": usGallonLiters,
  "uk-gal": imperialGallonLiters,
};

function toLitersPer100Km(value: number, unit: EfficiencyUnit) {
  if (!(value > 0)) return Number.NaN;
  switch (unit) {
    case "l100km":
      return value;
    case "kml":
      return 100 / value;
    case "mpg-us":
      return (100 * usGallonLiters) / (mileKilometers * value);
    case "mpg-uk":
      return (100 * imperialGallonLiters) / (mileKilometers * value);
    default:
      throw new RangeError("Unexpected unit");
  }
}

interface FuelTripInput {
  readonly distance: number;
  readonly distanceUnit: DistanceUnit;
  readonly efficiency: number;
  readonly efficiencyUnit: EfficiencyUnit;
  readonly passengers: number;
  readonly price: number;
  readonly roundTrip: boolean;
  readonly volumeUnit: VolumeUnit;
}

export function fuelTripCost(input: FuelTripInput) {
  const kilometers =
    input.distance * (input.distanceUnit === "mi" ? mileKilometers : 1) * (input.roundTrip ? 2 : 1);
  const liters = (kilometers * toLitersPer100Km(input.efficiency, input.efficiencyUnit)) / 100;
  const volume = liters / volumeUnitLiters[input.volumeUnit];
  const cost = volume * input.price;
  return {
    kilometers,
    liters,
    volume,
    cost,
    costPerPerson: cost / Math.max(1, Math.floor(input.passengers)),
    costPerKilometer: kilometers > 0 ? cost / kilometers : Number.NaN,
  };
}

export interface ElectricDevice {
  readonly daysPerWeek: number;
  readonly hoursPerDay: number;
  readonly quantity: number;
  readonly watts: number;
}

export function dailyKilowattHours(device: ElectricDevice) {
  return (device.watts * device.quantity * device.hoursPerDay * (device.daysPerWeek / 7)) / 1000;
}

const daysPerYear = 365;

export function electricityCost(kilowattHoursPerDay: number, pricePerKilowattHour: number) {
  const perDay = kilowattHoursPerDay * pricePerKilowattHour;
  return { perDay, perMonth: (perDay * daysPerYear) / 12, perYear: perDay * daysPerYear };
}
