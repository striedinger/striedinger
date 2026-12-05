"use client";

import { useEffect, useState } from "react";

async function listDevices(kind: MediaDeviceKind) {
  if (!("mediaDevices" in navigator)) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter(function matchesKind(device) {
    return device.kind === kind && device.deviceId !== "";
  });
}

/**
 * The cameras or microphones the browser lists. Their labels appear once the person has granted
 * access, so call `refresh` after a stream opens.
 */
export function useMediaDevices(kind: MediaDeviceKind) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(
    function watchDevices() {
      const mediaDevices = typeof navigator === "object" ? navigator.mediaDevices : undefined;
      if (!mediaDevices) return;
      let isCurrent = true;
      async function updateDevices() {
        const found = await listDevices(kind);
        if (isCurrent) setDevices(found);
      }
      function handleDeviceChange() {
        void updateDevices();
      }
      handleDeviceChange();
      mediaDevices.addEventListener("devicechange", handleDeviceChange);
      return function stopWatching() {
        isCurrent = false;
        mediaDevices.removeEventListener("devicechange", handleDeviceChange);
      };
    },
    [kind],
  );

  async function refresh() {
    setDevices(await listDevices(kind));
  }

  return { devices, refresh };
}
