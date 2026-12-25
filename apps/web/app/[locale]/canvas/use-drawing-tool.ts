import { type PenId, type Tool, type ToolId, type ToolState, PEN_BY_ID } from "drawesome";
import { useState } from "react";

import type { StrokeStyle } from "./shared-stroke";

const initialColor = "#111111";
const maximumPenSize = 80;
const maximumEraserSize = 120;

type PenTuning = Readonly<
  Partial<Record<PenId, { readonly opacity: number; readonly size: number }>>
>;

function clampSize(size: number, maximum: number) {
  return Math.min(maximum, Math.max(1, size));
}

export function useDrawingTool() {
  const [tool, setTool] = useState<ToolState>({
    active: "pen",
    color: initialColor,
    eraserSize: 28,
    opacity: PEN_BY_ID.pen.defaultOpacity,
    size: PEN_BY_ID.pen.defaultSize,
  });
  const [ink, setInk] = useState(initialColor);
  const [ownInks, setOwnInks] = useState<Readonly<Partial<Record<PenId, string>>>>({});
  const [tuning, setTuning] = useState<PenTuning>({});

  function inkFor(id: PenId) {
    return ownInks[id] ?? PEN_BY_ID[id].defaultColor ?? ink;
  }

  function select(id: ToolId) {
    if (id === "eraser") {
      setTool({ ...tool, active: id });
      return;
    }
    const preset = PEN_BY_ID[id];
    setTool({
      ...tool,
      active: id,
      color: inkFor(id),
      opacity: tuning[id]?.opacity ?? preset.defaultOpacity,
      size: tuning[id]?.size ?? preset.defaultSize,
    });
  }

  function change(patch: Partial<ToolState>) {
    const next = { ...tool, ...patch };
    setTool(next);
    if (tool.active === "eraser") return;
    const pen = tool.active;
    if (patch.color !== undefined) {
      const { color } = patch;
      if (PEN_BY_ID[pen].defaultColor === undefined) setInk(color);
      else setOwnInks({ ...ownInks, [pen]: color });
    }
    if (patch.size !== undefined || patch.opacity !== undefined) {
      setTuning({ ...tuning, [pen]: { opacity: next.opacity, size: next.size } });
    }
  }

  function resize(delta: number) {
    change(
      tool.active === "eraser"
        ? { eraserSize: clampSize(tool.eraserSize + delta, maximumEraserSize) }
        : { size: clampSize(tool.size + delta, maximumPenSize) },
    );
  }

  const surfaceTool: Tool =
    tool.active === "eraser"
      ? { kind: "eraser", size: tool.eraserSize }
      : {
          color: tool.color,
          kind: "pen",
          opacity: tool.opacity,
          pen: tool.active,
          size: tool.size,
        };
  const strokeStyle: StrokeStyle = {
    color: tool.color,
    opacity: tool.opacity,
    size: tool.active === "eraser" ? tool.eraserSize : tool.size,
    tool: tool.active,
  };

  return { change, inkFor, resize, select, strokeStyle, surfaceTool, tool };
}
