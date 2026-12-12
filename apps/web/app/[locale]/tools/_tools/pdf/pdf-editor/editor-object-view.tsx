import type * as React from "react";

import type { EditorObject } from "./editor-objects";

import { occurrenceKey } from "../../../../../../lib/values";
import { getCssFontFamily } from "../documents-shared/pdf-css-fonts";
import { getArrowHead, getStrokePath, placePoints } from "./editor-geometry";
import { textBaseline, textLineHeight } from "./editor-objects";

interface EditorObjectViewProps {
  readonly object: EditorObject;
}

export function EditorObjectView({ object }: EditorObjectViewProps): React.JSX.Element {
  const { rect } = object;
  switch (object.kind) {
    case "whiteout": {
      return (
        <rect
          x={rect.left}
          y={rect.top}
          width={rect.width}
          height={rect.height}
          className="fill-white"
        />
      );
    }
    case "highlight": {
      return (
        <rect
          x={rect.left}
          y={rect.top}
          width={rect.width}
          height={rect.height}
          fill={object.color}
          opacity={0.4}
          className="mix-blend-multiply"
        />
      );
    }
    case "underline":
    case "strikeout": {
      const thickness = Math.max(1, rect.height * 0.08);
      const y =
        object.kind === "underline"
          ? rect.top + rect.height - thickness
          : rect.top + rect.height * 0.55;
      return (
        <line
          x1={rect.left}
          x2={rect.left + rect.width}
          y1={y}
          y2={y}
          stroke={object.color}
          strokeWidth={thickness}
        />
      );
    }
    case "rectangle": {
      const inset = object.lineWidth / 2;
      return (
        <rect
          x={rect.left + inset}
          y={rect.top + inset}
          width={Math.max(rect.width - object.lineWidth, 0)}
          height={Math.max(rect.height - object.lineWidth, 0)}
          fill="none"
          stroke={object.color}
          strokeWidth={object.lineWidth}
        />
      );
    }
    case "ellipse": {
      return (
        <ellipse
          cx={rect.left + rect.width / 2}
          cy={rect.top + rect.height / 2}
          rx={Math.max(rect.width - object.lineWidth, 0) / 2}
          ry={Math.max(rect.height - object.lineWidth, 0) / 2}
          fill="none"
          stroke={object.color}
          strokeWidth={object.lineWidth}
        />
      );
    }
    case "line":
    case "arrow": {
      const [from = [0, 0] as const, to = [0, 0] as const] = placePoints(
        [object.from, object.to],
        rect,
      );
      const head = object.kind === "arrow" ? getArrowHead(from, to, object.lineWidth) : undefined;
      return (
        <g stroke={object.color} strokeWidth={object.lineWidth} strokeLinecap="round">
          <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
          {head ? (
            <polygon
              points={`${head[0][0]},${head[0][1]} ${to[0]},${to[1]} ${head[1][0]},${head[1][1]}`}
              fill={object.color}
              strokeLinejoin="round"
            />
          ) : null}
        </g>
      );
    }
    case "ink": {
      return (
        <path
          d={getStrokePath(placePoints(object.points, rect))}
          fill="none"
          stroke={object.color}
          strokeWidth={object.lineWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }
    case "image": {
      return (
        <image
          href={object.asset.url}
          x={rect.left}
          y={rect.top}
          width={rect.width}
          height={rect.height}
          preserveAspectRatio="none"
        />
      );
    }
    case "note": {
      return (
        <g>
          <rect
            x={rect.left}
            y={rect.top}
            width={rect.width}
            height={rect.height}
            rx={3}
            fill={object.color}
            stroke="#00000033"
            strokeWidth={0.75}
          />
          <path
            d={`M ${rect.left + 5} ${rect.top + 7} h ${rect.width - 10} M ${rect.left + 5} ${rect.top + 11} h ${rect.width - 10} M ${rect.left + 5} ${rect.top + 15} h ${rect.width - 14}`}
            stroke="#00000080"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        </g>
      );
    }
    case "text": {
      const nextKey = occurrenceKey();
      return (
        <text
          fill={object.color}
          fontFamily={getCssFontFamily(object.family)}
          fontSize={object.size}
          fontStyle={object.italic ? "italic" : "normal"}
          fontWeight={object.bold ? 700 : 400}
          className="whitespace-pre"
        >
          {object.text.split(/\r?\n/u).map(function renderLine(line, index) {
            return (
              <tspan
                key={nextKey(line)}
                x={rect.left}
                y={rect.top + object.size * (textBaseline + index * textLineHeight)}
              >
                {line}
              </tspan>
            );
          })}
        </text>
      );
    }
    default:
      throw new RangeError("Unexpected kind");
  }
}
