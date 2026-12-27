import { useEffect, useRef, useState } from "react";

import type { LiveTrain, LiveTrainSnapshot } from "./types";

import { createStopAlarm } from "./stop-alarm";
import { findTrain } from "./train-positions";
import { useScreenAwake } from "./use-screen-awake";

export interface StopAlert {
  readonly trainId: string;
  readonly route: string;
  readonly stationId: string;
  readonly arrivalSeconds: number;
  readonly isRinging: boolean;
}

export interface StopAlertControls {
  readonly alert: StopAlert | null;
  readonly toggle: (train: LiveTrain, stationId: string) => void;
  readonly cancel: () => void;
}

const warningSeconds = 75;
const lingerSeconds = 60;

function findArrival(train: LiveTrain | undefined, stationId: string): number | undefined {
  return train?.stops.find(function isStop([id]) {
    return id === stationId;
  })?.[1];
}

export function useStopAlert(snapshot: LiveTrainSnapshot | null): StopAlertControls {
  const [alert, setAlert] = useState<StopAlert | null>(null);
  const alarm = useRef<ReturnType<typeof createStopAlarm> | null>(null);
  const latestArrival = alert
    ? findArrival(findTrain(snapshot, alert.trainId), alert.stationId)
    : undefined;
  if (alert && latestArrival !== undefined && latestArrival !== alert.arrivalSeconds)
    setAlert({ ...alert, arrivalSeconds: latestArrival });

  const isRinging = alert?.isRinging === true;
  const arrivalSeconds = alert?.arrivalSeconds ?? null;
  useScreenAwake(alert !== null);

  useEffect(
    function waitForStop(): (() => void) | undefined {
      if (arrivalSeconds === null) return undefined;
      const dueSeconds = arrivalSeconds + (isRinging ? lingerSeconds : -warningSeconds);
      const timeoutId = window.setTimeout(
        function advanceAlert() {
          if (!isRinging) alarm.current?.ring();
          setAlert(function ringThenClear(current) {
            return current && !isRinging ? { ...current, isRinging: true } : null;
          });
        },
        Math.max(0, dueSeconds * 1_000 - Date.now()),
      );
      return function cancelTimeout() {
        window.clearTimeout(timeoutId);
      };
    },
    [arrivalSeconds, isRinging],
  );

  useEffect(function closeOnLeave() {
    return function closeAlarm() {
      alarm.current?.close();
      alarm.current = null;
    };
  }, []);

  function toggle(train: LiveTrain, stationId: string) {
    const arrival = findArrival(train, stationId);
    const isSame = alert?.trainId === train.id && alert.stationId === stationId;
    if (isSame || arrival === undefined) {
      setAlert(null);
      return;
    }
    alarm.current ??= createStopAlarm();
    setAlert({
      trainId: train.id,
      route: train.route,
      stationId,
      arrivalSeconds: arrival,
      isRinging: false,
    });
  }

  function cancel() {
    setAlert(null);
  }

  return { alert, toggle, cancel };
}
