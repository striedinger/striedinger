"use client";
import type * as React from "react";

import { useState, useSyncExternalStore } from "react";

import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";

interface NotificationSwitchProps {
  readonly label: string;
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

export function NotificationSwitch({ label }: NotificationSwitchProps): React.JSX.Element | null {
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
