import type { UnitConverterMessageKey } from "./unit-converter-messages";

/** A unit of measure and how to convert it to and from its category's base unit. */
export interface UnitDefinition {
  fromBase: (value: number) => number;
  id: string;
  /** Units whose symbol is clear in every language, such as `MB`, have no name. */
  name?: UnitConverterMessageKey;
  symbol: string;
  toBase: (value: number) => number;
}

export interface UnitCategory {
  defaultFrom: string;
  defaultTo: string;
  id: string;
  name: UnitConverterMessageKey;
  units: readonly [UnitDefinition, ...UnitDefinition[]];
}

function linear(
  id: string,
  symbol: string,
  factor: number,
  name?: UnitConverterMessageKey,
): UnitDefinition {
  return {
    id,
    symbol,
    ...(name ? { name } : {}),
    toBase: function scaleToBase(value) {
      return value * factor;
    },
    fromBase: function scaleFromBase(value) {
      return value / factor;
    },
  };
}

/** A unit inversely proportional to the base, such as km/L against L/100 km. */
function inverse(
  id: string,
  symbol: string,
  constant: number,
  name: UnitConverterMessageKey,
): UnitDefinition {
  return {
    id,
    symbol,
    name,
    toBase: function invertToBase(value) {
      return constant / value;
    },
    fromBase: function invertFromBase(value) {
      return constant / value;
    },
  };
}

function affine(
  id: string,
  symbol: string,
  scale: number,
  offset: number,
  name: UnitConverterMessageKey,
): UnitDefinition {
  return {
    id,
    symbol,
    name,
    toBase: function shiftToBase(value) {
      return (value + offset) * scale;
    },
    fromBase: function shiftFromBase(value) {
      return value / scale - offset;
    },
  };
}

const usGallonLiters = 3.785_411_784;
const imperialGallonLiters = 4.546_09;
const mileMeters = 1609.344;
const poundKilograms = 0.453_592_37;
const footPoundForceJoules = 1.355_817_948_331_4;

/** Every category the unit converter offers, with exact factors where a definition exists. */
export const unitCategories: readonly [UnitCategory, ...UnitCategory[]] = [
  {
    id: "length",
    name: "Length",
    defaultFrom: "m",
    defaultTo: "ft",
    units: [
      linear("nm", "nm", 1e-9, "Nanometer"),
      linear("um", "µm", 1e-6, "Micrometer"),
      linear("mm", "mm", 1e-3, "Millimeter"),
      linear("cm", "cm", 1e-2, "Centimeter"),
      linear("m", "m", 1, "Meter"),
      linear("km", "km", 1000, "Kilometer"),
      linear("in", "in", 0.0254, "Inch"),
      linear("ft", "ft", 0.3048, "Foot"),
      linear("yd", "yd", 0.9144, "Yard"),
      linear("mi", "mi", mileMeters, "Mile"),
      linear("nmi", "nmi", 1852, "Nautical mile"),
      linear("au", "au", 149_597_870_700, "Astronomical unit"),
      linear("ly", "ly", 9.460_730_472_580_8e15, "Light-year"),
    ],
  },
  {
    id: "mass",
    name: "Weight and mass",
    defaultFrom: "kg",
    defaultTo: "lb",
    units: [
      linear("mg", "mg", 1e-6, "Milligram"),
      linear("g", "g", 1e-3, "Gram"),
      linear("kg", "kg", 1, "Kilogram"),
      linear("t", "t", 1000, "Metric ton"),
      linear("ct", "ct", 2e-4, "Carat"),
      linear("gr", "gr", 6.479_891e-5, "Grain"),
      linear("oz", "oz", poundKilograms / 16, "Ounce"),
      linear("ozt", "oz t", 0.031_103_476_8, "Troy ounce"),
      linear("lb", "lb", poundKilograms, "Pound"),
      linear("st", "st", poundKilograms * 14, "Stone"),
      linear("short-ton", "ton (US)", poundKilograms * 2000, "Short ton (US)"),
      linear("long-ton", "ton (UK)", poundKilograms * 2240, "Long ton (UK)"),
    ],
  },
  {
    id: "temperature",
    name: "Temperature",
    defaultFrom: "c",
    defaultTo: "f",
    units: [
      affine("c", "°C", 1, 273.15, "Celsius"),
      affine("f", "°F", 5 / 9, 459.67, "Fahrenheit"),
      affine("k", "K", 1, 0, "Kelvin"),
      affine("r", "°R", 5 / 9, 0, "Rankine"),
    ],
  },
  {
    id: "speed",
    name: "Speed",
    defaultFrom: "kmh",
    defaultTo: "mph",
    units: [
      linear("ms", "m/s", 1, "Meters per second"),
      linear("kmh", "km/h", 1 / 3.6, "Kilometers per hour"),
      linear("mph", "mph", mileMeters / 3600, "Miles per hour"),
      linear("kn", "kn", 1852 / 3600, "Knot"),
      linear("fts", "ft/s", 0.3048, "Feet per second"),
    ],
  },
  {
    id: "area",
    name: "Area",
    defaultFrom: "m2",
    defaultTo: "ft2",
    units: [
      linear("mm2", "mm²", 1e-6, "Square millimeter"),
      linear("cm2", "cm²", 1e-4, "Square centimeter"),
      linear("m2", "m²", 1, "Square meter"),
      linear("ha", "ha", 1e4, "Hectare"),
      linear("km2", "km²", 1e6, "Square kilometer"),
      linear("in2", "in²", 0.0254 ** 2, "Square inch"),
      linear("ft2", "ft²", 0.3048 ** 2, "Square foot"),
      linear("yd2", "yd²", 0.9144 ** 2, "Square yard"),
      linear("ac", "ac", 4046.856_422_4, "Acre"),
      linear("mi2", "mi²", mileMeters ** 2, "Square mile"),
    ],
  },
  {
    id: "volume",
    name: "Volume",
    defaultFrom: "l",
    defaultTo: "us-gal",
    units: [
      linear("ml", "mL", 1e-3, "Milliliter"),
      linear("cl", "cL", 1e-2, "Centiliter"),
      linear("l", "L", 1, "Liter"),
      linear("m3", "m³", 1000, "Cubic meter"),
      linear("cm3", "cm³", 1e-3, "Cubic centimeter"),
      linear("in3", "in³", 0.016_387_064, "Cubic inch"),
      linear("ft3", "ft³", 28.316_846_592, "Cubic foot"),
      linear("metric-tsp", "tsp", 5e-3, "Teaspoon (metric)"),
      linear("metric-tbsp", "tbsp", 15e-3, "Tablespoon (metric)"),
      linear("metric-cup", "cup", 0.25, "Cup (metric)"),
      linear("us-tsp", "tsp (US)", usGallonLiters / 768, "Teaspoon (US)"),
      linear("us-tbsp", "tbsp (US)", usGallonLiters / 256, "Tablespoon (US)"),
      linear("us-floz", "fl oz (US)", usGallonLiters / 128, "Fluid ounce (US)"),
      linear("us-cup", "cup (US)", usGallonLiters / 16, "Cup (US)"),
      linear("us-pt", "pt (US)", usGallonLiters / 8, "Pint (US)"),
      linear("us-qt", "qt (US)", usGallonLiters / 4, "Quart (US)"),
      linear("us-gal", "gal (US)", usGallonLiters, "Gallon (US)"),
      linear("imp-floz", "fl oz (UK)", imperialGallonLiters / 160, "Fluid ounce (UK)"),
      linear("imp-pt", "pt (UK)", imperialGallonLiters / 8, "Pint (UK)"),
      linear("imp-qt", "qt (UK)", imperialGallonLiters / 4, "Quart (UK)"),
      linear("imp-gal", "gal (UK)", imperialGallonLiters, "Gallon (UK)"),
    ],
  },
  {
    id: "data",
    name: "Data size",
    defaultFrom: "GB",
    defaultTo: "GiB",
    units: [
      linear("bit", "bit", 1 / 8, "Bit"),
      linear("kbit", "kbit", 1e3 / 8),
      linear("Mbit", "Mbit", 1e6 / 8),
      linear("Gbit", "Gbit", 1e9 / 8),
      linear("Kibit", "Kibit", 1024 / 8),
      linear("Mibit", "Mibit", 1024 ** 2 / 8),
      linear("B", "B", 1, "Byte"),
      linear("kB", "kB", 1e3),
      linear("MB", "MB", 1e6),
      linear("GB", "GB", 1e9),
      linear("TB", "TB", 1e12),
      linear("PB", "PB", 1e15),
      linear("KiB", "KiB", 1024),
      linear("MiB", "MiB", 1024 ** 2),
      linear("GiB", "GiB", 1024 ** 3),
      linear("TiB", "TiB", 1024 ** 4),
      linear("PiB", "PiB", 1024 ** 5),
    ],
  },
  {
    id: "transfer",
    name: "Data transfer rate",
    defaultFrom: "Mbps",
    defaultTo: "MBps",
    units: [
      linear("bps", "bit/s", 1),
      linear("kbps", "kbit/s", 1e3),
      linear("Mbps", "Mbit/s", 1e6),
      linear("Gbps", "Gbit/s", 1e9),
      linear("Bps", "B/s", 8),
      linear("kBps", "kB/s", 8e3),
      linear("MBps", "MB/s", 8e6),
      linear("GBps", "GB/s", 8e9),
      linear("KiBps", "KiB/s", 8 * 1024),
      linear("MiBps", "MiB/s", 8 * 1024 ** 2),
      linear("GiBps", "GiB/s", 8 * 1024 ** 3),
    ],
  },
  {
    id: "time",
    name: "Time",
    defaultFrom: "h",
    defaultTo: "min",
    units: [
      linear("ns", "ns", 1e-9, "Nanosecond"),
      linear("us", "µs", 1e-6, "Microsecond"),
      linear("ms", "ms", 1e-3, "Millisecond"),
      linear("s", "s", 1, "Second"),
      linear("min", "min", 60, "Minute"),
      linear("h", "h", 3600, "Hour"),
      linear("d", "d", 86_400, "Day"),
      linear("wk", "wk", 604_800, "Week"),
      linear("mo", "mo", 2_629_746, "Month (average)"),
      linear("yr", "yr", 31_556_952, "Year (average)"),
      linear("decade", "dec", 315_569_520, "Decade"),
      linear("century", "c", 3_155_695_200, "Century"),
    ],
  },
  {
    id: "pressure",
    name: "Pressure",
    defaultFrom: "bar",
    defaultTo: "psi",
    units: [
      linear("pa", "Pa", 1, "Pascal"),
      linear("hpa", "hPa", 100, "Hectopascal"),
      linear("kpa", "kPa", 1e3, "Kilopascal"),
      linear("mpa", "MPa", 1e6, "Megapascal"),
      linear("mbar", "mbar", 100, "Millibar"),
      linear("bar", "bar", 1e5, "Bar"),
      linear("atm", "atm", 101_325, "Standard atmosphere"),
      linear("psi", "psi", (poundKilograms * 9.806_65) / 0.0254 ** 2, "Pound per square inch"),
      linear("torr", "Torr", 101_325 / 760, "Torr"),
      linear("mmhg", "mmHg", 133.322_387_415, "Millimeter of mercury"),
      linear("inhg", "inHg", 3386.388_666_6, "Inch of mercury"),
    ],
  },
  {
    id: "energy",
    name: "Energy",
    defaultFrom: "kcal",
    defaultTo: "kj",
    units: [
      linear("j", "J", 1, "Joule"),
      linear("kj", "kJ", 1e3, "Kilojoule"),
      linear("mj", "MJ", 1e6, "Megajoule"),
      linear("cal", "cal", 4.184, "Calorie"),
      linear("kcal", "kcal", 4184, "Kilocalorie"),
      linear("wh", "Wh", 3600, "Watt-hour"),
      linear("kwh", "kWh", 3.6e6, "Kilowatt-hour"),
      linear("ev", "eV", 1.602_176_634e-19, "Electronvolt"),
      linear("btu", "BTU", 1055.055_852_62, "British thermal unit"),
      linear("ftlbf", "ft·lbf", footPoundForceJoules, "Foot-pound"),
    ],
  },
  {
    id: "power",
    name: "Power",
    defaultFrom: "kw",
    defaultTo: "hp",
    units: [
      linear("w", "W", 1, "Watt"),
      linear("kw", "kW", 1e3, "Kilowatt"),
      linear("mw", "MW", 1e6, "Megawatt"),
      linear("hp", "hp", footPoundForceJoules * 550, "Horsepower (mechanical)"),
      linear("ps", "PS", 735.498_75, "Horsepower (metric)"),
      linear("btuh", "BTU/h", 1055.055_852_62 / 3600, "BTU per hour"),
      linear("ftlbfs", "ft·lbf/s", footPoundForceJoules, "Foot-pound per second"),
    ],
  },
  {
    id: "frequency",
    name: "Frequency",
    defaultFrom: "mhz",
    defaultTo: "khz",
    units: [
      linear("hz", "Hz", 1, "Hertz"),
      linear("khz", "kHz", 1e3),
      linear("mhz", "MHz", 1e6),
      linear("ghz", "GHz", 1e9),
      linear("rpm", "rpm", 1 / 60, "Revolutions per minute"),
    ],
  },
  {
    id: "angle",
    name: "Angle",
    defaultFrom: "deg",
    defaultTo: "rad",
    units: [
      linear("deg", "°", 1, "Degree"),
      linear("rad", "rad", 180 / Math.PI, "Radian"),
      linear("grad", "gon", 0.9, "Gradian"),
      linear("arcmin", "′", 1 / 60, "Arcminute"),
      linear("arcsec", "″", 1 / 3600, "Arcsecond"),
      linear("turn", "tr", 360, "Turn"),
    ],
  },
  {
    id: "fuel",
    name: "Fuel economy",
    defaultFrom: "l100km",
    defaultTo: "mpg-us",
    units: [
      linear("l100km", "L/100 km", 1, "Liters per 100 kilometers"),
      inverse("kml", "km/L", 100, "Kilometers per liter"),
      inverse(
        "mpg-us",
        "mpg (US)",
        (100 * usGallonLiters * 1000) / mileMeters,
        "Miles per gallon (US)",
      ),
      inverse(
        "mpg-uk",
        "mpg (UK)",
        (100 * imperialGallonLiters * 1000) / mileMeters,
        "Miles per gallon (UK)",
      ),
    ],
  },
];

/** Converts a value between two units of the same category. */
export function convertUnit(value: number, from: UnitDefinition, to: UnitDefinition) {
  if (from.id === to.id) return value;
  return to.fromBase(from.toBase(value));
}

/** Finds a category by id, falling back to the first. */
export function findUnitCategory(categoryId: string): UnitCategory {
  return (
    unitCategories.find(function matchesId(category) {
      return category.id === categoryId;
    }) ?? unitCategories[0]
  );
}

/** Finds a unit in a category by id, falling back to the first. */
export function findUnit(category: UnitCategory, unitId: string): UnitDefinition {
  return (
    category.units.find(function matchesId(unit) {
      return unit.id === unitId;
    }) ?? category.units[0]
  );
}
