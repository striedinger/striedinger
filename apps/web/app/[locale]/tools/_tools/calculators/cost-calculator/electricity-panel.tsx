"use client";
import type * as React from "react";

import { useState } from "react";

import type { CostPanelProps } from "./cost-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatNumber, getCurrencySymbol } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ListActionRow } from "../shared/list-action-row";
import { nextItemId } from "../shared/list-items";
import { ResultHero } from "../shared/result-hero";
import { dailyKilowattHours, electricityCost } from "./cost";
import { DeviceSection, type DeviceItem } from "./device-section";

const maxDevices = 20;

export function ElectricityPanel({
  currency,
  locale,
  messages,
}: CostPanelProps): React.JSX.Element {
  const [pricePerKwh, setPricePerKwh] = useState(0.25);
  const [devices, setDevices] = useState<readonly DeviceItem[]>([
    { id: 1, name: "", watts: 150, hoursPerDay: 24, daysPerWeek: 7, quantity: 1 },
    { id: 2, name: "", watts: 60, hoursPerDay: 5, daysPerWeek: 7, quantity: 4 },
  ]);
  const price = finiteOrZero(pricePerKwh);

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  function deviceName(device: DeviceItem, index: number) {
    return device.name.trim() || formatMessage(messages["Device {number}"], { number: index + 1 });
  }

  const usage = devices.map(function measureDevice(device) {
    const kilowattHours = dailyKilowattHours({
      watts: finiteOrZero(device.watts),
      hoursPerDay: finiteOrZero(device.hoursPerDay),
      daysPerWeek: finiteOrZero(device.daysPerWeek),
      quantity: finiteOrZero(device.quantity),
    });
    return { kilowattHours, cost: electricityCost(kilowattHours, price) };
  });
  const totalKilowattHours = usage.reduce(function addUsage(
    sum,
    item: {
      readonly kilowattHours: number;
      readonly cost: {
        readonly perDay: number;
        readonly perMonth: number;
        readonly perYear: number;
      };
    },
  ) {
    return sum + item.kilowattHours;
  }, 0);
  const total = electricityCost(totalKilowattHours, price);

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          messages["Check the label or charger for the power in watts. Months average 30.4 days."]
        }
      >
        <ToolNumberRow
          label={messages["Price per kWh"]}
          value={pricePerKwh}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setPricePerKwh}
        />
      </IosListSection>
      {devices.map(function renderDevice(device, index) {
        return (
          <DeviceSection
            key={device.id}
            device={device}
            heading={formatMessage(messages["Device {number}"], { number: index + 1 })}
            messages={messages}
            onChange={function updateDevice(nextDevice) {
              setDevices(
                devices.map(function replaceDevice(item) {
                  return item.id === nextDevice.id ? nextDevice : item;
                }),
              );
            }}
            onRemove={
              devices.length > 1
                ? function removeDevice() {
                    setDevices(
                      devices.filter(function keepOthers(item) {
                        return item.id !== device.id;
                      }),
                    );
                  }
                : undefined
            }
          />
        );
      })}
      <IosListSection className="px-0">
        <ListActionRow
          label={messages["Add device"]}
          disabled={devices.length >= maxDevices}
          onClick={function addDevice() {
            setDevices([
              ...devices,
              {
                id: nextItemId(devices),
                name: "",
                watts: 100,
                hoursPerDay: 1,
                daysPerWeek: 7,
                quantity: 1,
              },
            ]);
          }}
        />
      </IosListSection>
      <ResultHero
        label={messages["Cost per month"]}
        value={money(total.perMonth)}
        detail={`${formatNumber(locale, totalKilowattHours, 2)} kWh × ${money(price)} × 365 ÷ 12`}
      />
      <CalculatorTable
        heading={messages.Electricity}
        columns={[
          messages.Name,
          messages["Energy per day"],
          messages["Per day"],
          messages["Per month"],
          messages["Per year"],
        ]}
        rows={[
          ...devices.map(function describeDevice(device, index) {
            const item = usage[index];
            return [
              deviceName(device, index),
              `${formatNumber(locale, item?.kilowattHours ?? 0, 2)} kWh`,
              money(item?.cost.perDay ?? 0),
              money(item?.cost.perMonth ?? 0),
              money(item?.cost.perYear ?? 0),
            ];
          }),
          [
            messages.Total,
            `${formatNumber(locale, totalKilowattHours, 2)} kWh`,
            money(total.perDay),
            money(total.perMonth),
            money(total.perYear),
          ],
        ]}
      />
    </>
  );
}
