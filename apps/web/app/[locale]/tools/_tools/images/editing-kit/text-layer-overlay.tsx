"use client";

import type { Point, Size } from "./geometry";
import type { TextLayer } from "./text-layers";

import { TextLayerBox } from "./text-layer-box";
import { measureTextLayerBox } from "./text-layers";

interface TextLayerOverlayProps {
  canvasSize: Size;
  layerLabel: string;
  layers: readonly TextLayer[];
  onMove: (id: string, center: Point) => void;
  onSelect: (id: string | null) => void;
  selectedId: string | null;
}

export function TextLayerOverlay({
  canvasSize,
  layerLabel,
  layers,
  onMove,
  onSelect,
  selectedId,
}: TextLayerOverlayProps) {
  return (
    <div
      className="absolute inset-0"
      onPointerDown={function clearSelection(event) {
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
