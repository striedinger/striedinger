import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MetadataSummary } from "./describe-metadata";
import type { ImageMetadataMessageKey } from "./image-metadata-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { hasText } from "../../../../../../lib/values";
import { formatExposureTime } from "./describe-metadata";

interface MetadataCameraSectionProps {
  readonly locale: string;
  readonly messages: ToolMessages<ImageMetadataMessageKey>;
  readonly summary: MetadataSummary;
}

const orientationLabels: Readonly<Record<number, ImageMetadataMessageKey>> = {
  1: "Normal",
  2: "Flipped horizontally",
  3: "Rotated 180°",
  4: "Flipped vertically",
  5: "Flipped horizontally, rotated 270° clockwise",
  6: "Rotated 90° clockwise",
  7: "Flipped horizontally, rotated 90° clockwise",
  8: "Rotated 270° clockwise",
};

interface Detail {
  readonly label: string;
  readonly value: string;
}

export function MetadataCameraSection<Props extends MetadataCameraSectionProps>({
  locale,
  messages,
  summary,
}: Readonly<Props>): React.JSX.Element | null {
  const details: Detail[] = [];
  function add(label: string, value: string | undefined) {
    if (hasText(value)) details.push({ label, value });
  }
  const orientationLabel =
    summary.orientation === undefined ? undefined : orientationLabels[summary.orientation];

  add(messages.Camera, summary.camera);
  add(messages.Lens, summary.lens);
  add(
    messages["Shutter Speed"],
    summary.exposureTime === undefined ? undefined : formatExposureTime(summary.exposureTime),
  );
  add(
    messages.Aperture,
    summary.aperture === undefined ? undefined : `ƒ/${Number(summary.aperture.toFixed(1))}`,
  );
  add(messages.ISO, summary.iso === undefined ? undefined : String(summary.iso));
  add(
    messages["Focal Length"],
    summary.focalLength === undefined
      ? undefined
      : summary.focalLength35 !== undefined &&
          Math.round(summary.focalLength35) !== Math.round(summary.focalLength)
        ? formatMessage(messages["{focal} mm ({equivalent} mm equivalent)"], {
            focal: Number(summary.focalLength.toFixed(1)),
            equivalent: Math.round(summary.focalLength35),
          })
        : `${Number(summary.focalLength.toFixed(1))} mm`,
  );
  add(
    messages["Exposure Compensation"],
    summary.exposureBias === undefined
      ? undefined
      : `${summary.exposureBias > 0 ? "+" : ""}${Number(summary.exposureBias.toFixed(2))} EV`,
  );
  add(
    messages.Flash,
    summary.flashFired === undefined
      ? undefined
      : summary.flashFired
        ? messages.Fired
        : messages["Did not fire"],
  );
  add(
    messages["Date Taken"],
    summary.takenAt instanceof Date
      ? getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(
          summary.takenAt,
        )
      : summary.takenAt,
  );
  add(messages.Software, summary.software);
  add(messages.Artist, summary.artist);
  add(messages.Copyright, summary.copyright);
  add(messages.Orientation, orientationLabel ? messages[orientationLabel] : undefined);

  if (details.length === 0) return null;
  return (
    <IosListSection className="px-0" header={messages.Camera}>
      {details.map(function renderDetail(detail) {
        return <IosValueRow key={detail.label} label={detail.label} value={detail.value} />;
      })}
    </IosListSection>
  );
}
