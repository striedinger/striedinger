import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";

interface KeyOutputPaneProps {
  copiedLabel: string;
  copyLabel: string;
  downloadLabel: string;
  fileName: string;
  heading: string;
  value: string;
}

/** One exported key with copy and download actions. */
export function KeyOutputPane({
  copiedLabel,
  copyLabel,
  downloadLabel,
  fileName,
  heading,
  value,
}: KeyOutputPaneProps) {
  return (
    <ToolTextPane
      heading={heading}
      monospace
      size="sm"
      value={value}
      action={
        <span className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`${downloadLabel} ${fileName}`}
            className={cn(iosChipButtonClassName, "[&_svg]:size-4")}
            onClick={function downloadKey() {
              downloadBlob(new Blob([value], { type: "text/plain" }), fileName);
            }}
          >
            <DownloadIcon aria-hidden="true" />
          </button>
          <ToolCopyButton label={copyLabel} copiedLabel={copiedLabel} value={value} />
        </span>
      }
    />
  );
}
