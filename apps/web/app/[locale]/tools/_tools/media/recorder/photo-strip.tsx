"use client";
import type * as React from "react";

import { Image } from "@workspace/ui/components/image";
import { useState } from "react";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { ListActionRow } from "../shared/list-action-row";

export interface Photo {
  readonly blob: Blob;
  readonly id: number;
  readonly url: string;
}

interface PhotoStripProps {
  readonly labels: {
    readonly clear: string;
    readonly downloadFailed: string;
    readonly downloadZip: string;
    readonly photo: string;
    readonly photos: string;
    readonly save: string;
  };
  readonly onClear: () => void;
  readonly photos: readonly Photo[];
}

function photoFileName(photo: Photo) {
  return `photo-${photo.id}.jpg`;
}

async function downloadZip(photos: readonly Photo[]) {
  const zip = await createZip(
    photos.map(function toEntry(photo) {
      return { data: photo.blob, name: photoFileName(photo) };
    }),
  );
  downloadBlob(zip, "photos.zip");
}

export function PhotoStrip({ labels, onClear, photos }: PhotoStripProps): React.JSX.Element {
  const [hasDownloadFailed, setHasDownloadFailed] = useState(false);
  return (
    <IosListSection
      className="px-0"
      header={labels.photos}
      footer={
        hasDownloadFailed ? (
          <span role="alert" className="text-ios-red">
            {labels.downloadFailed}
          </span>
        ) : null
      }
    >
      <li className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4">
        {photos.map(function renderPhoto(photo, index) {
          const name = formatMessage(labels.photo, { number: index + 1 });
          return (
            <button
              key={photo.id}
              type="button"
              aria-label={`${labels.save}: ${name}`}
              className="overflow-hidden rounded-ios-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-80"
              onClick={function savePhoto() {
                downloadBlob(photo.blob, photoFileName(photo));
              }}
            >
              <Image
                src={photo.url}
                alt={name}
                className="aspect-square w-full"
                imageClassName="size-full object-cover"
              />
            </button>
          );
        })}
      </li>
      {photos.length > 1 ? (
        <ListActionRow
          label={labels.downloadZip}
          onClick={function downloadAll() {
            setHasDownloadFailed(false);
            downloadZip(photos).catch(function reportFailure() {
              setHasDownloadFailed(true);
            });
          }}
        />
      ) : null}
      <ListActionRow label={labels.clear} tone="destructive" onClick={onClear} />
    </IosListSection>
  );
}
