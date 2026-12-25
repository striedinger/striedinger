import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import {
  type DrawControls,
  type PenId,
  type ToolId,
  type ToolState,
  PENS,
  ToolIcon,
  Toolbar,
} from "drawesome";
import { useState } from "react";

import type { ViewSize } from "./canvas-view";

import { SizeSlider } from "./size-slider";
import { maximumEraserSize, maximumPenSize } from "./use-drawing-tool";

const drawesomeTokensClassName = "sd";
const compactWidth = 740;
const compactPenIds = new Set<PenId>(["pencil", "pen", "marker", "highlighter", "brush"]);
const compactPens = PENS.filter(function isCompactPen(pen: { readonly id: PenId }) {
  return compactPenIds.has(pen.id);
});
const fullControls: DrawControls = { clear: false, size: false };
const compactControls: DrawControls = {
  clear: false,
  custom: false,
  opacity: false,
  size: false,
};
const eraserDotColor = "#c9c7c2";
const edgeInset = 20;
const bottomDiscRadius = 28;
const railDiscRadius = 33;

interface CanvasToolbarProps {
  readonly canRedo: boolean;
  readonly canUndo: boolean;
  readonly inkFor: (id: PenId) => string;
  readonly onChange: (patch: Partial<ToolState>) => void;
  readonly onRedo: () => void;
  readonly onSelect: (id: ToolId) => void;
  readonly onUndo: () => void;
  readonly size: ViewSize;
  readonly sizeLabel: string;
  readonly tool: ToolState;
}

function clearNothing() {}

export function CanvasToolbar<InputProps extends CanvasToolbarProps>({
  canRedo,
  canUndo,
  inkFor,
  onChange,
  onRedo,
  onSelect,
  onUndo,
  size,
  sizeLabel,
  tool,
}: Readonly<InputProps>): React.JSX.Element {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isCompact = size.width < compactWidth;
  const isEraser = tool.active === "eraser";
  const shift = isCompact
    ? size.height / 2 - edgeInset - railDiscRadius
    : size.width / 2 - edgeInset - bottomDiscRadius;

  return (
    <>
      {isCollapsed ? null : (
        <SizeSlider
          color={isEraser ? eraserDotColor : tool.color}
          label={sizeLabel}
          maximum={isEraser ? maximumEraserSize : maximumPenSize}
          value={isEraser ? tool.eraserSize : tool.size}
          onChange={function changeSize(nextSize) {
            onChange(isEraser ? { eraserSize: nextSize } : { size: nextSize });
          }}
        />
      )}
      <div
        data-theme="light"
        data-depth="regular"
        className={cn(
          drawesomeTokensClassName,
          "absolute z-10",
          isCompact
            ? "top-1/2 left-3 -translate-y-1/2"
            : "bottom-safe-min-5 left-1/2 -translate-x-1/2",
        )}
      >
        <Toolbar
          key={isCompact ? "rail" : "bar"}
          canRedo={canRedo}
          canUndo={canUndo}
          collapsed={isCollapsed}
          controls={isCompact ? compactControls : fullControls}
          hasStrokes={false}
          icon={<ToolIcon id={tool.active} color={tool.color} size={42} />}
          inkFor={inkFor}
          pens={isCompact ? compactPens : PENS}
          placement={isCompact ? "left" : "bottom"}
          shift={shift}
          theme="light"
          tool={tool}
          onChange={onChange}
          onClear={clearNothing}
          onCollapse={function collapse() {
            setIsCollapsed(true);
          }}
          onExpand={function expand() {
            setIsCollapsed(false);
          }}
          onRedo={onRedo}
          onSelect={onSelect}
          onUndo={onUndo}
        />
      </div>
    </>
  );
}
