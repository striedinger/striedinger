"use client";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MeshDesign } from "./background-design";
import type { BackgroundGeneratorMessageKey } from "./background-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../generators-shared/format-units";
import { createRandomMesh } from "./random-mesh";

interface MeshEditorProps {
  mesh: MeshDesign;
  messages: ToolMessages<BackgroundGeneratorMessageKey>;
  onChange: (mesh: MeshDesign) => void;
  onSelect: (id: string | undefined) => void;
  selectedId: string | undefined;
}

const maxPoints = 8;

/** The mesh's base color, spread, selected point color, and point list controls. */
export function MeshEditor({ mesh, messages, onChange, onSelect, selectedId }: MeshEditorProps) {
  const selected = mesh.points.find(function isSelected(point) {
    return point.id === selectedId;
  });

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          messages[
            "Drag the points to move the colors. Select a point to change its color; use the arrow keys to nudge it."
          ]
        }
      >
        <ToolColorRow
          label={messages["Base Color"]}
          value={mesh.base}
          onChange={function changeBase(base) {
            onChange({ ...mesh, base });
          }}
        />
        <ToolSliderRow
          label={messages.Spread}
          min={20}
          max={100}
          value={mesh.spread}
          formatValue={formatPercent}
          onChange={function changeSpread(spread) {
            onChange({ ...mesh, spread });
          }}
        />
        {selected ? (
          <ToolColorRow
            label={messages["Point Color"]}
            value={selected.color}
            onChange={function changeColor(color) {
              onChange({
                ...mesh,
                points: mesh.points.map(function updatePoint(point) {
                  return point.id === selected.id ? { ...point, color } : point;
                }),
              });
            }}
          />
        ) : null}
      </IosListSection>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          disabled={mesh.points.length >= maxPoints}
          className={iosChipButtonClassName}
          onClick={function addPoint() {
            const id = crypto.randomUUID();
            onChange({ ...mesh, points: [...mesh.points, { id, x: 50, y: 50, color: "#ffffff" }] });
            onSelect(id);
          }}
        >
          {messages["Add Point"]}
        </button>
        <button
          type="button"
          disabled={!selected || mesh.points.length <= 1}
          className={cn(iosChipButtonClassName, "text-ios-red")}
          onClick={function removePoint() {
            onChange({
              ...mesh,
              points: mesh.points.filter(function keepOthers(point) {
                return point.id !== selectedId;
              }),
            });
            onSelect(undefined);
          }}
        >
          {messages["Remove Point"]}
        </button>
        <button
          type="button"
          className={iosChipButtonClassName}
          onClick={function randomize() {
            onChange(createRandomMesh(mesh.points.length, mesh.spread));
            onSelect(undefined);
          }}
        >
          {messages.Randomize}
        </button>
      </div>
    </>
  );
}
