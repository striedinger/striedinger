"use client";
import type * as React from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

interface SampleButtonProps {
  readonly label: string;
  readonly onClick: () => void;
}

export function SampleButton({ label, onClick }: SampleButtonProps): React.JSX.Element {
  return (
    <button type="button" className={iosChipButtonClassName} onClick={onClick}>
      {label}
    </button>
  );
}
