import type * as React from "react";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";

interface ViewerShortcutsProps {
  readonly heading: string;
  readonly shortcuts: readonly { readonly action: string; readonly keys: string }[];
}

export function ViewerShortcuts({ heading, shortcuts }: ViewerShortcutsProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={heading}>
      {shortcuts.map(function renderShortcut(shortcut) {
        return (
          <IosValueRow
            key={shortcut.keys}
            label={shortcut.action}
            value={shortcut.keys}
            monospaceValue
          />
        );
      })}
    </IosListSection>
  );
}
