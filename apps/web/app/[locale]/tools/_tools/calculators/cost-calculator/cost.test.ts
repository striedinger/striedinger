import { describe, expect, it } from "vitest";

import { dailyKilowattHours, electricityCost, fuelTripCost, toLitersPer100Km } from "./cost";

describe("fuel", function () {
  it("converts fuel economy units to liters per 100 km", function () {
    expect(toLitersPer100Km(8, "l100km")).toBe(8);
    expect(toLitersPer100Km(20, "kml")).toBe(5);
    expect(toLitersPer100Km(30, "mpg-us")).toBeCloseTo(7.8405, 4);
    expect(toLitersPer100Km(30, "mpg-uk")).toBeCloseTo(9.416, 4);
    expect(toLitersPer100Km(0, "kml")).toBeNaN();
  });

  it("prices a round trip and splits it", function () {
    const trip = fuelTripCost({
      distance: 150,
      distanceUnit: "km",
      efficiency: 6,
      efficiencyUnit: "l100km",
      price: 1.8,
      volumeUnit: "l",
      roundTrip: true,
      passengers: 3,
    });
    expect(trip.liters).toBeCloseTo(18, 10);
    expect(trip.cost).toBeCloseTo(32.4, 10);
    expect(trip.costPerPerson).toBeCloseTo(10.8, 10);
  });

  it("works in miles, mpg, and gallons", function () {
    const trip = fuelTripCost({
      distance: 300,
      distanceUnit: "mi",
      efficiency: 30,
      efficiencyUnit: "mpg-us",
      price: 3.5,
      volumeUnit: "us-gal",
      roundTrip: false,
      passengers: 1,
    });
    expect(trip.volume).toBeCloseTo(10, 10);
    expect(trip.cost).toBeCloseTo(35, 10);
  });
});

describe("electricity", function () {
  it("averages use across the week and prices it", function () {
    const kwh = dailyKilowattHours({ watts: 100, quantity: 2, hoursPerDay: 5, daysPerWeek: 7 });
    expect(kwh).toBe(1);
    const cost = electricityCost(kwh, 0.3);
    expect(cost.perDay).toBeCloseTo(0.3, 10);
    expect(cost.perMonth).toBeCloseTo(9.125, 10);
    expect(cost.perYear).toBeCloseTo(109.5, 10);
    expect(
      dailyKilowattHours({ watts: 1000, quantity: 1, hoursPerDay: 1, daysPerWeek: 5 }),
    ).toBeCloseTo(5 / 7, 10);
  });
});
