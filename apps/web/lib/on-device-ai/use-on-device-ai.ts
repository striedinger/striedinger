"use client";
import { useSyncExternalStore } from "react";

import { consumeResult } from "../consume-result";

export type OnDeviceAiApi =
  | "LanguageDetector"
  | "LanguageModel"
  | "Proofreader"
  | "Rewriter"
  | "Summarizer"
  | "Translator";

export interface OnDeviceAiProbe {
  readonly api: OnDeviceAiApi;
  readonly check: () => Promise<AIAvailability>;
  readonly key: string;
}

const probes = new Map<string, OnDeviceAiProbe>();
const results = new Map<string, boolean>();
const pendingKeys = new Set<string>();
const listeners = new Set<() => void>();

export function hasOnDeviceAi(api: OnDeviceAiApi) {
  return typeof globalThis === "object" && api in globalThis;
}

export function defineOnDeviceAiProbe(
  api: OnDeviceAiApi,
  key: string,
  check: () => Promise<AIAvailability>,
): OnDeviceAiProbe {
  const probeKey = `${api}:${key}`;
  let probe = probes.get(probeKey);
  if (!probe) {
    probe = { api, check, key: probeKey };
    probes.set(probeKey, probe);
  }
  return probe;
}

function notifyListeners() {
  for (const listener of listeners) listener();
}

function startProbe(probe: OnDeviceAiProbe) {
  if (results.has(probe.key) || pendingKeys.has(probe.key) || !hasOnDeviceAi(probe.api)) return;
  pendingKeys.add(probe.key);
  consumeResult(
    probe.check().then(
      function isUsable(availability) {
        return availability !== "unavailable";
      },
      function treatErrorAsUnavailable() {
        return false;
      },
    ),
    function storeResult(isAvailable) {
      pendingKeys.delete(probe.key);
      results.set(probe.key, isAvailable);
      notifyListeners();
    },
  ).catch(function ignoreListenerErrors() {});
}

export function useOnDeviceAi(probe: OnDeviceAiProbe | null) {
  return useSyncExternalStore(
    function subscribeToAvailability(listener) {
      listeners.add(listener);
      if (probe) startProbe(probe);
      return function unsubscribeFromAvailability() {
        listeners.delete(listener);
      };
    },
    function readAvailability() {
      return probe ? results.get(probe.key) === true : false;
    },
    function readServerAvailability() {
      return false;
    },
  );
}
