"use client";
import type * as React from "react";

import { IosSheet } from "../../../components/ios/ios-sheet";
import { PairingPanel, type PairingPanelProps } from "./pairing-panel";

interface DeviceDrawerProps extends PairingPanelProps {
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
}

export function DeviceDrawer({
  onOpenChange,
  open,
  ...pairingProps
}: DeviceDrawerProps): React.JSX.Element {
  const { labels } = pairingProps;

  return (
    <IosSheet
      open={open}
      onOpenChange={onOpenChange}
      title={labels.nearbyDevices}
      closeLabel={labels.closeDevices}
      description={labels.connectToJoin}
      contentClassName="px-4 pt-4 pb-6"
      followsKeyboard
    >
      <PairingPanel {...pairingProps} />
    </IosSheet>
  );
}
