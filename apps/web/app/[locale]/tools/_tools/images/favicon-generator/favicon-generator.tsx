"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FaviconGeneratorMessageKey } from "./favicon-generator-messages";
import type { IconDesign, IconImage } from "./icon-design";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { buildFaviconPackage } from "./build-favicon-package";
import { createHeadSnippet, createWebManifest } from "./favicon-files";
import { FaviconPreviews } from "./favicon-previews";
import { FaviconSourceSettings } from "./favicon-source-settings";
import { loadIconSource } from "./load-icon-source";

interface FaviconGeneratorProps {
  readonly messages: ToolMessages<FaviconGeneratorMessageKey>;
}

const defaultDesign: IconDesign = {
  background: "#007aff",
  bold: true,
  font: "rounded",
  padding: 0.12,
  shape: "rounded",
  source: "text",
  text: "A",
  textColor: "#ffffff",
  transparent: false,
};

export function FaviconGenerator({ messages }: FaviconGeneratorProps): React.JSX.Element {
  const [design, setDesign] = useState(defaultDesign);
  const [image, setImage] = useState<IconImage>();
  const [fileName, setFileName] = useState<string>();
  const [appName, setAppName] = useState("");
  const [shortName, setShortName] = useState("");
  const [themeColor, setThemeColor] = useState("#007aff");
  const [includeIos, setIncludeIos] = useState(true);
  const [includeAndroid, setIncludeAndroid] = useState(true);
  const [isBuilding, setIsBuilding] = useState(false);
  const [error, setError] = useState("");
  const previewDesign = useDebouncedValue(design, 60);
  const name = appName.trim() || messages["My Website"];
  const backgroundColor = design.transparent ? "#ffffff" : design.background;
  const hasSvg = design.source === "image" && Boolean(image?.svg);
  const headSnippet = createHeadSnippet({ hasSvg, themeColor });
  const manifest = createWebManifest({
    name,
    shortName: shortName.trim(),
    themeColor,
    backgroundColor,
  });

  async function openFile(file: File) {
    try {
      const nextImage = await loadIconSource(file);
      if (image?.image instanceof ImageBitmap) image.image.close();
      setImage(nextImage);
      setFileName(file.name);
      setDesign({ ...design, source: "image", transparent: true, padding: 0 });
      setError("");
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  function openFirstFile(files: readonly File[]) {
    const [file] = files;
    if (file) void openFile(file);
  }

  async function downloadPackage() {
    setIsBuilding(true);
    setError("");
    try {
      const zip = await buildFaviconPackage(design, image, {
        name,
        shortName: shortName.trim(),
        themeColor,
        backgroundColor,
        includeAndroid,
        includeIos,
      });
      downloadBlob(zip, "favicons.zip");
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsBuilding(false);
    }
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-6">
        <FaviconSourceSettings
          design={design}
          image={image}
          fileName={fileName}
          messages={messages}
          onChange={function updateDesign(update) {
            setDesign({ ...design, ...update });
          }}
          onFiles={openFirstFile}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
        <IosListSection className="px-0" header={messages["App Details"]}>
          <ToolTextInputRow
            label={messages["App Name"]}
            placeholder={messages["My Website"]}
            value={appName}
            onChange={setAppName}
          />
          <ToolTextInputRow
            label={messages["Short Name"]}
            value={shortName}
            onChange={setShortName}
          />
          <ToolColorRow
            label={messages["Theme Color"]}
            value={themeColor}
            onChange={setThemeColor}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages.Package}
          footer={
            messages[
              "Always includes favicon.ico (16, 32, 48), PNG favicons, the 180 px Apple touch icon, 192 and 512 px PWA icons, a maskable icon, site.webmanifest, and the HTML tags. iOS sets include every size up to 1024 px with Contents.json."
            ]
          }
        >
          <IosSwitchRow
            label={messages["iOS App Icons"]}
            checked={includeIos}
            onCheckedChange={setIncludeIos}
          />
          <IosSwitchRow
            label={messages["Android Launcher Icons"]}
            checked={includeAndroid}
            onCheckedChange={setIncludeAndroid}
          />
        </IosListSection>
      </div>
      <div className="flex flex-col gap-6">
        <FaviconPreviews
          appName={appName.trim()}
          design={previewDesign}
          image={image}
          messages={messages}
        />
        <ToolTextPane
          heading={messages["HTML Tags"]}
          value={headSnippet}
          monospace
          size="sm"
          action={
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={headSnippet}
            />
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Paste these tags into your page's head."]}
            </Text>
          }
        />
        <ToolTextPane
          heading={messages["Web Manifest"]}
          value={manifest}
          monospace
          size="sm"
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={manifest} />
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          }
        />
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFirstFile} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isBuilding || (design.source === "image" && !image)}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startDownload() {
            void downloadPackage();
          }}
        >
          <span aria-live="polite">
            {isBuilding ? messages["Processing…"] : messages["Download ZIP"]}
          </span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
