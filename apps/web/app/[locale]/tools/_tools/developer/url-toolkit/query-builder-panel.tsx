"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { KeyValueRow } from "../web-shared/key-value-row";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { createKeyValueRow, getActivePairs } from "../web-shared/key-value-row";
import { KeyValueRowsEditor } from "../web-shared/key-value-rows-editor";
import { buildQueryString, joinUrlAndQuery, type ArrayStyle } from "./url-tools";

interface QueryBuilderPanelProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

export function QueryBuilderPanel({ messages }: QueryBuilderPanelProps): React.JSX.Element {
  const [baseUrl, setBaseUrl] = useState("https://example.com/search");
  const [rows, setRows] = useState<readonly KeyValueRow[]>(function createInitialRows() {
    return [
      createKeyValueRow("q", "coffee shops"),
      createKeyValueRow("tag", "open now"),
      createKeyValueRow("tag", "wifi"),
    ];
  });
  const [arrayStyle, setArrayStyle] = useState<ArrayStyle>("repeat");
  const [spaceAsPlus, setSpaceAsPlus] = useState(false);
  const query = buildQueryString(getActivePairs(rows), arrayStyle, spaceAsPlus);

  return (
    <>
      <IosListSection className="px-0">
        <EditableValueRow
          label={messages["Base URL (optional)"]}
          value={baseUrl}
          placeholder="https://example.com/path"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setBaseUrl}
        />
      </IosListSection>
      <KeyValueRowsEditor
        heading={messages.Parameters}
        rows={rows}
        labels={{
          add: messages["Add parameter"],
          enabled: messages.Enabled,
          key: messages.Name,
          remove: messages.Remove,
          value: messages.Value,
        }}
        onChange={setRows}
      />
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Array style"]}
          value={arrayStyle}
          options={[
            { value: "repeat", label: messages["Repeat name (a=1&a=2)"] },
            { value: "brackets", label: messages["Brackets (a[]=1&a[]=2)"] },
            { value: "index", label: messages["Index (a[0]=1&a[1]=2)"] },
            { value: "comma", label: messages["Comma (a=1,2)"] },
          ]}
          onChange={setArrayStyle}
        />
        <IosSwitchRow
          label={messages["Spaces as +"]}
          checked={spaceAsPlus}
          onCheckedChange={setSpaceAsPlus}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages["Query string"]}
          value={query}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["Full URL"]}
          value={baseUrl.trim() ? joinUrlAndQuery(baseUrl.trim(), query) : ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
    </>
  );
}
