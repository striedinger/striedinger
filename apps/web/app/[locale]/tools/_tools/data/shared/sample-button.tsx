"use client";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

interface SampleButtonProps {
  label: string;
  onClick: () => void;
}

/** A capsule beside an input's heading that fills the input with sample data. */
export function SampleButton({ label, onClick }: SampleButtonProps) {
  return (
    <button type="button" className={iosChipButtonClassName} onClick={onClick}>
      {label}
    </button>
  );
}
