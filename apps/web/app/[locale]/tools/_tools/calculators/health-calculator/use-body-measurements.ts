"use client";

import { useState } from "react";

import { inchCentimeters, poundKilograms } from "./health";

export type UnitSystem = "metric" | "imperial";

/** Height and weight kept in metric, with imperial views that convert as people type. */
export function useBodyMeasurements(initialUnitSystem: UnitSystem) {
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(initialUnitSystem);
  const [heightCm, setHeightCm] = useState(175);
  const [weightKg, setWeightKg] = useState(70);
  const totalInches = heightCm / inchCentimeters;
  const feet = Math.floor(totalInches / 12);

  function setFeetAndInches(nextFeet: number, nextInches: number) {
    setHeightCm(((nextFeet || 0) * 12 + (nextInches || 0)) * inchCentimeters);
  }

  function setPounds(pounds: number) {
    setWeightKg(pounds * poundKilograms);
  }

  return {
    unitSystem,
    setUnitSystem,
    heightCm,
    setHeightCm,
    weightKg,
    setWeightKg,
    feet,
    inches: Math.round((totalInches - feet * 12) * 10) / 10,
    pounds: Math.round((weightKg / poundKilograms) * 10) / 10,
    setFeetAndInches,
    setPounds,
  };
}

export type BodyMeasurements = ReturnType<typeof useBodyMeasurements>;
