"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { PhotoGeometry, PhotoLook } from "./photo-edit-state";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { createThumbnailBase } from "../editing-kit/create-thumbnail-base";
import { effectLabelKeys } from "../editing-kit/effect-labels";
import { EffectThumbnail } from "../editing-kit/effect-thumbnail";
import { formatPercent } from "../editing-kit/format-values";
import { getCropRect, photoFilterIds } from "./photo-edit-state";
import { renderGeometry } from "./render-photo";

interface FiltersPanelProps {
  readonly geometry: PhotoGeometry;
  readonly look: PhotoLook;
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
  readonly onChange: (look: PhotoLook) => void;
  readonly source: SourceImage;
}

const thumbnailSide = 160;

export function FiltersPanel<Props extends FiltersPanelProps>({
  geometry,
  look,
  messages,
  onChange,
  source,
}: Readonly<Props>): React.JSX.Element {
  const rendered = renderGeometry(source.preview, source.bitmap, geometry, source.previewScale);
  const base = createThumbnailBase(rendered, thumbnailSide);
  const crop = getCropRect(source.bitmap, geometry);
  const scale = thumbnailSide / Math.min(crop.width, crop.height);

  return (
    <IosListSection className="px-0" header={messages.Filters}>
      <li className="px-3 py-3">
        <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-5 lg:grid-cols-3">
          <EffectThumbnail
            base={base}
            effect={null}
            scale={scale}
            label={messages.Original}
            isSelected={look.filter === null}
            onSelect={function clearFilter() {
              onChange({ ...look, filter: null });
            }}
          />
          {photoFilterIds.map(function renderFilter(filter) {
            return (
              <EffectThumbnail
                key={filter}
                base={base}
                effect={filter}
                scale={scale}
                label={messages[effectLabelKeys[filter]]}
                isSelected={look.filter === filter}
                onSelect={function selectFilter() {
                  onChange({ ...look, filter });
                }}
              />
            );
          })}
        </ul>
      </li>
      {look.filter ? (
        <ToolSliderRow
          label={messages.Intensity}
          min={0}
          max={100}
          value={look.filterIntensity}
          formatValue={formatPercent}
          onChange={function changeIntensity(filterIntensity) {
            onChange({ ...look, filterIntensity });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
