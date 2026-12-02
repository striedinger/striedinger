"use client";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { useId, useState } from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { toolRowInputClassName } from "../../../../../../components/tools/tool-row-styles";

/** The translated strings of the password prompt. */
export interface PdfPasswordLabels {
  /** Explains that the PDF is encrypted, such as "This PDF is protected with a password.". */
  description: string;
  incorrect: string;
  password: string;
  unlock: string;
}

interface PdfPasswordSectionProps {
  /** Whether the last password tried was wrong. */
  incorrect: boolean;
  labels: PdfPasswordLabels;
  onUnlock: (password: string) => void;
}

/** Asks for the password of an encrypted PDF, which is only used on this device. */
export function PdfPasswordSection({ incorrect, labels, onUnlock }: PdfPasswordSectionProps) {
  const [password, setPassword] = useState("");
  const inputId = useId();

  return (
    <form
      className="flex flex-col"
      onSubmit={function submitPassword(event) {
        event.preventDefault();
        onUnlock(password);
      }}
    >
      <div className="flex items-start gap-3 rounded-ios-xl bg-ios-grouped-cell px-4 py-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-ios-sm bg-ios-orange text-white [&_svg]:size-4.5"
        >
          <LockIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Text className="text-ios-subheadline text-ios-label">{labels.description}</Text>
          <div className="flex items-center gap-2">
            <label htmlFor={inputId} className="sr-only">
              {labels.password}
            </label>
            <input
              id={inputId}
              type="password"
              value={password}
              placeholder={labels.password}
              autoComplete="off"
              className={`${toolRowInputClassName} h-9 rounded-ios-sm bg-ios-tertiary-fill px-3 text-left`}
              onChange={function updatePassword(event) {
                setPassword(event.currentTarget.value);
              }}
            />
            <button type="submit" className={iosChipButtonClassName} disabled={password === ""}>
              {labels.unlock}
            </button>
          </div>
        </div>
      </div>
      {incorrect ? (
        <Text role="alert" className="px-5 pt-2 text-ios-footnote text-ios-red">
          {labels.incorrect}
        </Text>
      ) : null}
    </form>
  );
}
