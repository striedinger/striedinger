"use client";
import type * as React from "react";

import { useState } from "react";

import type { CostPanelProps } from "./cost-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatCurrency, formatNumber, getCurrencySymbol } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { fuelTripCost, type DistanceUnit, type EfficiencyUnit, type VolumeUnit } from "./cost";

const volumeSymbols: Readonly<Record<VolumeUnit, string>> = {
  l: "L",
  "us-gal": "gal (US)",
  "uk-gal": "gal (UK)",
};

export function FuelPanel({ currency, locale, messages }: CostPanelProps): React.JSX.Element {
  const prefersMiles = locale === "en";
  const [distance, setDistance] = useState(prefersMiles ? 250 : 400);
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(prefersMiles ? "mi" : "km");
  const [efficiency, setEfficiency] = useState(prefersMiles ? 30 : 6.5);
  const [efficiencyUnit, setEfficiencyUnit] = useState<EfficiencyUnit>(
    prefersMiles ? "mpg-us" : "l100km",
  );
  const [price, setPrice] = useState(prefersMiles ? 3.4 : 1.75);
  const [volumeUnit, setVolumeUnit] = useState<VolumeUnit>(prefersMiles ? "us-gal" : "l");
  const [roundTrip, setRoundTrip] = useState(false);
  const [passengers, setPassengers] = useState(1);
  const trip = fuelTripCost({
    distance,
    distanceUnit,
    efficiency,
    efficiencyUnit,
    price,
    volumeUnit,
    roundTrip,
    passengers: Number.isFinite(passengers) ? passengers : 1,
  });
  const isValid = Number.isFinite(trip.cost);
  const distanceInUnit = trip.kilometers / (distanceUnit === "mi" ? 1.609_344 : 1);

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Distance}
          value={distance}
          min={0}
          unit={distanceUnit}
          onChange={setDistance}
        />
        <ToolSelectRow
          label={messages["Distance unit"]}
          value={distanceUnit}
          options={[
            { value: "km", label: messages.Kilometers },
            { value: "mi", label: messages.Miles },
          ]}
          onChange={setDistanceUnit}
        />
        <IosSwitchRow
          label={messages["Round trip"]}
          checked={roundTrip}
          onCheckedChange={setRoundTrip}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages["Fuel economy"]}
          value={efficiency}
          min={0}
          onChange={setEfficiency}
        />
        <ToolSelectRow
          label={messages.Unit}
          value={efficiencyUnit}
          options={[
            { value: "l100km", label: messages["Liters per 100 km"] },
            { value: "kml", label: messages["Kilometers per liter"] },
            { value: "mpg-us", label: messages["Miles per gallon (US)"] },
            { value: "mpg-uk", label: messages["Miles per gallon (UK)"] },
          ]}
          onChange={setEfficiencyUnit}
        />
        <ToolNumberRow
          label={messages["Fuel price"]}
          value={price}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setPrice}
        />
        <ToolSelectRow
          label={messages["Priced per"]}
          value={volumeUnit}
          options={[
            { value: "l", label: messages.Liter },
            { value: "us-gal", label: messages["US gallon"] },
            { value: "uk-gal", label: messages["UK gallon"] },
          ]}
          onChange={setVolumeUnit}
        />
        <ToolNumberRow
          label={messages["People sharing the cost"]}
          value={passengers}
          min={1}
          step={1}
          onChange={setPassengers}
        />
      </IosListSection>
      <ResultHero
        label={messages["Trip cost"]}
        value={isValid ? money(trip.cost) : messages["Enter a distance, fuel economy, and price."]}
        isError={!isValid}
        detail={
          isValid
            ? `${formatNumber(locale, trip.volume, 2)} ${volumeSymbols[volumeUnit]} × ${money(price)}`
            : undefined
        }
      />
      {isValid ? (
        <ResultRows
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          rows={[
            [
              messages["Fuel needed"],
              volumeUnit === "l"
                ? `${formatNumber(locale, trip.liters, 2)} L`
                : `${formatNumber(locale, trip.volume, 2)} ${volumeSymbols[volumeUnit]} · ${formatNumber(locale, trip.liters, 2)} L`,
            ],
            [
              messages["Total distance"],
              `${formatNumber(locale, distanceInUnit, 1)} ${distanceUnit}`,
            ],
            [messages["Cost per person"], money(trip.costPerPerson)],
            [
              formatMessage(messages["Cost per {unit}"], { unit: distanceUnit }),
              money(trip.cost / distanceInUnit),
            ],
          ]}
        />
      ) : null}
    </>
  );
}
