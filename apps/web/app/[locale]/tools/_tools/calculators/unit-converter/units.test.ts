import { describe, expect, it } from "vitest";

import { convertUnit, findUnit, findUnitCategory } from "./units";

function convert(categoryId: string, value: number, fromId: string, toId: string) {
  const category = findUnitCategory(categoryId);
  return convertUnit(value, findUnit(category, fromId), findUnit(category, toId));
}

describe("convertUnit", function () {
  it("uses exact international definitions for length and mass", function () {
    expect(convert("length", 1, "mi", "km")).toBeCloseTo(1.609_344, 12);
    expect(convert("length", 1, "ft", "in")).toBeCloseTo(12, 12);
    expect(convert("mass", 1, "lb", "g")).toBeCloseTo(453.592_37, 9);
    expect(convert("mass", 1, "st", "lb")).toBeCloseTo(14, 12);
  });

  it("applies temperature offsets", function () {
    expect(convert("temperature", 100, "c", "f")).toBeCloseTo(212, 10);
    expect(convert("temperature", -40, "f", "c")).toBeCloseTo(-40, 10);
    expect(convert("temperature", 0, "c", "k")).toBeCloseTo(273.15, 10);
    expect(convert("temperature", 491.67, "r", "c")).toBeCloseTo(0, 10);
  });

  it("converts US and imperial cooking volumes", function () {
    expect(convert("volume", 1, "us-cup", "us-tbsp")).toBeCloseTo(16, 10);
    expect(convert("volume", 1, "us-tbsp", "us-tsp")).toBeCloseTo(3, 10);
    expect(convert("volume", 1, "us-gal", "l")).toBeCloseTo(3.785_411_784, 12);
    expect(convert("volume", 1, "imp-pt", "ml")).toBeCloseTo(568.261_25, 8);
    expect(convert("volume", 1, "imp-floz", "ml")).toBeCloseTo(28.413_062_5, 8);
  });

  it("distinguishes decimal and binary data sizes and bits", function () {
    expect(convert("data", 1, "GiB", "MB")).toBeCloseTo(1073.741_824, 9);
    expect(convert("data", 1, "MB", "kbit")).toBeCloseTo(8000, 9);
    expect(convert("transfer", 100, "Mbps", "MBps")).toBeCloseTo(12.5, 12);
  });

  it("inverts fuel economy units", function () {
    expect(convert("fuel", 10, "l100km", "kml")).toBeCloseTo(10, 12);
    expect(convert("fuel", 30, "mpg-us", "l100km")).toBeCloseTo(7.840_486, 5);
    expect(convert("fuel", 30, "mpg-us", "mpg-uk")).toBeCloseTo(36.028_6, 3);
    expect(convert("fuel", 0, "kml", "l100km")).toBe(Number.POSITIVE_INFINITY);
  });

  it("converts speed, pressure, energy, power, time, and angles", function () {
    expect(convert("speed", 100, "kmh", "mph")).toBeCloseTo(62.137_119, 5);
    expect(convert("pressure", 1, "atm", "psi")).toBeCloseTo(14.695_949, 5);
    expect(convert("pressure", 760, "torr", "atm")).toBeCloseTo(1, 12);
    expect(convert("energy", 1, "kwh", "kj")).toBeCloseTo(3600, 9);
    expect(convert("power", 1, "hp", "w")).toBeCloseTo(745.699_872, 5);
    expect(convert("time", 1, "d", "min")).toBe(1440);
    expect(convert("angle", Math.PI, "rad", "deg")).toBeCloseTo(180, 10);
    expect(convert("area", 1, "ac", "ft2")).toBeCloseTo(43_560, 6);
  });
});
