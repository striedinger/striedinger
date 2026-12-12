import type * as React from "react";

import { IosListSection } from "../../../components/ios/ios-list-section";

interface PairingTextFieldProps {
  readonly id: string;
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly value: string;
}

export function PairingTextField({
  id,
  label,
  onChange,
  value,
}: PairingTextFieldProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={<label htmlFor={id}>{label}</label>}>
      <li className="flex">
        <textarea
          id={id}
          value={value}
          onChange={function updateValue(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange(event.currentTarget.value);
          }}
          placeholder="nearby1c.…"
          rows={3}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          className="min-h-24 w-full resize-none bg-transparent px-4 py-3 font-mono text-ios-callout break-all text-ios-label outline-none placeholder:text-ios-tertiary-label"
        />
      </li>
    </IosListSection>
  );
}
