import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TotpGeneratorMessageKey } from "./totp-generator-messages";

import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { hasText } from "../../../../../../lib/values";
import { createQrMatrix, renderQrSvg } from "../../utilities/qr-generator/qr-render";
import { SvgPreview } from "../../utilities/shared/svg-preview";

interface TotpSetupQrProps {
  readonly messages: ToolMessages<TotpGeneratorMessageKey>;
  readonly uri: string;
}

export function TotpSetupQr({ messages, uri }: TotpSetupQrProps): React.JSX.Element {
  const matrix = createQrMatrix(uri, "M", 4);
  const svg = matrix
    ? renderQrSvg(matrix, { foreground: "#000000", background: "#ffffff", shape: "square" })
    : undefined;

  return (
    <div className="flex flex-col items-center gap-3">
      <ToolPreviewSurface className="w-full p-4">
        {hasText(svg) ? (
          <SvgPreview
            svg={svg}
            label={messages["Setup QR code"]}
            className="aspect-square w-full max-w-64"
          />
        ) : null}
      </ToolPreviewSurface>
      <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
        {messages["Scan this with an authenticator app to add the account."]}
      </Text>
      <ToolCopyButton
        label={messages["Copy Setup Link"]}
        copiedLabel={messages["Link Copied"]}
        value={uri}
      />
    </div>
  );
}
