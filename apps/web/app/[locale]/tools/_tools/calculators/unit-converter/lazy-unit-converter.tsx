"use client";

import dynamic from "next/dynamic";

export const LazyUnitConverter = dynamic(async function loadUnitConverter() {
  const toolModule = await import("./unit-converter");
  return toolModule.UnitConverter;
});
