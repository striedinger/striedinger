import type * as React from "react";

import { LocationArrowIcon } from "@workspace/icons/location-arrow-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GpsCoordinates } from "./describe-metadata";
import type { ImageMetadataMessageKey } from "./image-metadata-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface MetadataLocationSectionProps {
  readonly locale: string;
  readonly location: GpsCoordinates;
  readonly messages: ToolMessages<ImageMetadataMessageKey>;
}

export function MetadataLocationSection<Props extends MetadataLocationSectionProps>({
  locale,
  location,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const latitude = location.latitude.toFixed(6);
  const longitude = location.longitude.toFixed(6);
  const mapUrl = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`;

  return (
    <IosListSection
      className="px-0"
      header={messages.Location}
      footer={
        <>
          <span className="block text-ios-orange" role="note">
            {
              messages[
                "This photo reveals where it was taken. Remove its metadata before sharing it publicly."
              ]
            }
          </span>
          <span className="block pt-1">
            {messages["Opens OpenStreetMap in a new tab and sends it these coordinates."]}
          </span>
        </>
      }
    >
      <ToolCopyValueRow
        label={messages.Latitude}
        value={latitude}
        monospace
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
      />
      <ToolCopyValueRow
        label={messages.Longitude}
        value={longitude}
        monospace
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
      />
      {location.altitude === undefined ? null : (
        <ToolCopyValueRow
          label={messages.Altitude}
          value={`${getNumberFormat(locale, { maximumFractionDigits: 1 }).format(location.altitude)} m`}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      )}
      <li>
        <a
          href={mapUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="flex min-h-11 items-center gap-2 px-4 py-2.5 text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed [&_svg]:size-4.5"
        >
          <LocationArrowIcon aria-hidden="true" />
          <Text as="span" className="text-ios-body">
            {messages["Show on Map"]}
          </Text>
        </a>
      </li>
    </IosListSection>
  );
}
