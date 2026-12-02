import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";

interface ViewerShortcutsProps {
  heading: string;
  shortcuts: readonly { action: string; keys: string }[];
}

/** The keyboard shortcuts, listed as key and action rows. */
export function ViewerShortcuts({ heading, shortcuts }: ViewerShortcutsProps) {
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
