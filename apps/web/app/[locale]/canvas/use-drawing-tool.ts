import { type PenId, type Tool, type ToolId, type ToolState, PEN_BY_ID } from "drawesome";
import { useState } from "react";

import type { StrokeStyle } from "./shared-stroke";

const initialColor = "#111111";
export const maximumPenSize = 80;
export const maximumEraserSize = 120;

type PenTuning = Readonly<
  Partial<Record<PenId, { readonly opacity: number; readonly size: number }>>
>;

function clampSize(size: number, maximum: number) {
  return Math.min(maximum, Math.max(1, size));
}

interface DrawingToolState {
  readonly ink: string;
  readonly ownInks: Readonly<Partial<Record<PenId, string>>>;
  readonly tool: Readonly<ToolState>;
  readonly tuning: PenTuning;
}

function createDrawingToolState(): DrawingToolState {
  return {
    ink: initialColor,
    ownInks: {},
    tool: {
      active: "pen",
      color: initialColor,
      eraserSize: 28,
      opacity: PEN_BY_ID.pen.defaultOpacity,
      size: PEN_BY_ID.pen.defaultSize,
    },
    tuning: {},
  };
}

function readInk({ ink, ownInks }: DrawingToolState, id: PenId) {
  return ownInks[id] ?? PEN_BY_ID[id].defaultColor ?? ink;
}

function selectTool(state: DrawingToolState, id: ToolId): DrawingToolState {
  if (id === "eraser") return { ...state, tool: { ...state.tool, active: id } };
  const preset = PEN_BY_ID[id];
  const tuning = state.tuning[id];
  return {
    ...state,
    tool: {
      ...state.tool,
      active: id,
      color: readInk(state, id),
      opacity: tuning?.opacity ?? preset.defaultOpacity,
      size: tuning?.size ?? preset.defaultSize,
    },
  };
}

function rememberColor(state: DrawingToolState, color: string): DrawingToolState {
  const pen = state.tool.active === "eraser" ? "pen" : state.tool.active;
  return PEN_BY_ID[pen].defaultColor === undefined
    ? { ...state, ink: color }
    : { ...state, ownInks: { ...state.ownInks, [pen]: color } };
}

function changeTool<PatchType extends Partial<ToolState>>(
  state: DrawingToolState,
  patch: Readonly<PatchType>,
): DrawingToolState {
  const tool = { ...state.tool, ...patch };
  const colored = patch.color === undefined ? state : rememberColor(state, patch.color);
  if (state.tool.active === "eraser" || (patch.size === undefined && patch.opacity === undefined)) {
    return { ...colored, tool };
  }
  const tuned = { opacity: tool.opacity, size: tool.size };
  return { ...colored, tool, tuning: { ...state.tuning, [state.tool.active]: tuned } };
}

export function useDrawingTool() {
  const [state, setState] = useState(createDrawingToolState);
  const { tool } = state;

  function inkFor(id: PenId) {
    return readInk(state, id);
  }

  function select(id: ToolId) {
    setState(function applySelection(current) {
      return selectTool(current, id);
    });
  }

  function change(patch: Partial<ToolState>) {
    setState(function applyChange(current) {
      return changeTool(current, patch);
    });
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
