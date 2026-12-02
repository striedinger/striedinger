"use client";

import { useState, useSyncExternalStore } from "react";

import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";

interface NotificationSwitchProps {
  label: string;
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function getPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

function getServerPermission(): NotificationPermission | "unsupported" {
  return "unsupported";
}

/** Asks for permission to notify when a timer ends while the tab is in the background. */
export function NotificationSwitch({ label }: NotificationSwitchProps) {
  const browserPermission = useSyncExternalStore(
    subscribeToNothing,
    getPermission,
    getServerPermission,
  );
  const [requestedPermission, setRequestedPermission] = useState<NotificationPermission | null>(
    null,
  );
  const permission = requestedPermission ?? browserPermission;
  if (permission === "unsupported") return null;

  return (
    <IosSwitchRow
      label={label}
      checked={permission === "granted"}
      disabled={permission !== "default"}
      onCheckedChange={function requestPermission() {
        void Notification.requestPermission().then(setRequestedPermission);
      }}
    />
  );
}
