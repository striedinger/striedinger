"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SocialImageResizerMessageKey } from "./social-image-resizer-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { loadImageBitmap } from "../../../../../../lib/tools/images";
import { useCloseReplacedBitmap } from "../shared/use-close-replaced-bitmap";
import { PlatformResizer } from "./platform-resizer";
import { ProfilePictureMaker } from "./profile-picture-maker";

interface SocialImageResizerProps {
  readonly messages: ToolMessages<SocialImageResizerMessageKey>;
}

interface LoadedPhoto {
  readonly baseName: string;
  readonly bitmap: ImageBitmap;
}

type ResizerMode = "platform" | "profile";

export function SocialImageResizer({ messages }: SocialImageResizerProps): React.JSX.Element {
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [mode, setMode] = useState<ResizerMode>("platform");
  const [error, setError] = useState<string | null>(null);

  useCloseReplacedBitmap(photo?.bitmap ?? null);

  async function choosePhoto(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setError(null);
    try {
      const bitmap = await loadImageBitmap(file);
      setPhoto({ baseName: getBaseName(file.name), bitmap });
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  function handleFiles(files: readonly File[]) {
    void choosePhoto(files);
  }

  const errorMessage =
    error === null ? null : (
      <p role="alert" className="px-4 text-ios-footnote text-ios-red">
        {error}
      </p>
    );

  if (!photo) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Photo"],
            description:
              messages["Fit one photo to every platform size, or turn it into a profile picture."],
            drop: messages["Drop a photo to resize it"],
            note: messages["Your files stay on this device."],
            title: messages["Resize a Photo"],
          }}
          onFiles={handleFiles}
        />
        {errorMessage}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-wrap items-center gap-3">
        <IosSegmentedControl
          className="min-w-0 flex-1"
          label={messages["Platform Sizes"]}
          value={mode}
          options={[
            { value: "platform", label: messages["Platform Sizes"] },
            { value: "profile", label: messages["Profile Picture"] },
          ]}
          onChange={setMode}
        />
        <ToolFileButton accept="image/*" label={messages["Choose Another"]} onFiles={handleFiles} />
      </div>
      {errorMessage}
      {mode === "platform" ? (
        <PlatformResizer
          key={photo.baseName}
          photo={photo.bitmap}
          baseName={photo.baseName}
          messages={messages}
        />
      ) : (
        <ProfilePictureMaker
          key={photo.baseName}
          photo={photo.bitmap}
          baseName={photo.baseName}
          messages={messages}
        />
      )}
    </div>
  );
}
