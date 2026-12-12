"use client";
import type * as React from "react";

import type { Point, Size } from "./geometry";
import type { TextLayer } from "./text-layers";

import { TextLayerBox } from "./text-layer-box";
import { measureTextLayerBox } from "./text-layers";

interface TextLayerOverlayProps {
  readonly canvasSize: Size;
  readonly layerLabel: string;
  readonly layers: readonly TextLayer[];
  readonly onMove: (id: string, center: Point) => void;
  readonly onSelect: (id: string | null) => void;
  readonly selectedId: string | null;
}

export function TextLayerOverlay({
  canvasSize,
  layerLabel,
  layers,
  onMove,
  onSelect,
  selectedId,
}: TextLayerOverlayProps): React.JSX.Element {
  return (
    <div
      className="absolute inset-0"
      onPointerDown={function clearSelection<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.target === event.currentTarget) onSelect(null);
      }}
    >
      {layers.map(function renderLayerBox(layer) {
        return (
          <TextLayerBox
            key={layer.id}
            box={measureTextLayerBox(layer, canvasSize)}
            isSelected={layer.id === selectedId}
            label={`${layerLabel}: ${layer.text}`}
            layer={layer}
            onMove={function moveLayer(center) {
              onMove(layer.id, center);
            }}
            onSelect={function selectLayer() {
              onSelect(layer.id);
            }}
          />
        );
      })}
    </div>
  );
}
