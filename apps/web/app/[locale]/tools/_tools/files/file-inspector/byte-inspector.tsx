import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FileInspectorMessageKey } from "./file-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { decodeUtf8Character, formatBinary, readNumericValues } from "./byte-values";
import { formatOffset } from "./hex-format";

interface ByteInspectorProps {
  /** Up to eight bytes starting at the offset. */
  bytes: Uint8Array;
  messages: ToolMessages<FileInspectorMessageKey>;
  offset: number;
}

/** Every common reading of the bytes at the selected offset. */
export function ByteInspector({ bytes, messages, offset }: ByteInspectorProps) {
  const first = bytes[0];
  const character = decodeUtf8Character(bytes);

  return (
    <IosListSection className="px-0" header={messages["Byte Inspector"]}>
      <IosValueRow
        label={messages.Offset}
        monospaceValue
        value={`0x${formatOffset(offset, 1)} · ${offset}`}
      />
      <IosValueRow
        label={messages.Binary}
        monospaceValue
        value={first === undefined ? "—" : formatBinary(first)}
      />
      <IosValueRow
        label={messages["UTF-8 Character"]}
        value={
          character === null
            ? "—"
            : `${JSON.stringify(character).slice(1, -1)} · U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`
        }
      />
      {readNumericValues(bytes).map(function renderValue(entry) {
        return (
          <IosValueRow
            key={entry.label}
            label={entry.label}
            monospaceLabel
            monospaceValue
            value={entry.value}
          />
        );
      })}
    </IosListSection>
  );
}
