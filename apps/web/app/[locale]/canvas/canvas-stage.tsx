import type * as React from "react";

import { type DrawingController, type Stroke, DrawSurface } from "drawesome";
import { Suspense, useEffect, useRef, useState } from "react";

import type { CanvasSnapshot } from "./shared-stroke";
import type { CanvasLabels } from "./types";

import "drawesome/styles.css";

import { CanvasNotice } from "./canvas-notice";
import { CanvasToolbar } from "./canvas-toolbar";
import { loadPainterIdentity } from "./painter-identity";
import { PeerPointer } from "./peer-pointer";
import { PeerStroke } from "./peer-stroke";
import { PresencePill } from "./presence-pill";
import { boardSize } from "./shared-stroke";
import { SnapshotReceiver } from "./snapshot-receiver";
import { canvasPixelSize } from "./stroke-board";
import { useCanvasPointers } from "./use-canvas-pointers";
import { useCanvasShortcuts } from "./use-canvas-shortcuts";
import { useCanvasView } from "./use-canvas-view";
import { useDrawingTool } from "./use-drawing-tool";
import { useSharedCanvas } from "./use-shared-canvas";
import { useSnapshotRefresh } from "./use-snapshot-refresh";

const dotSpacing = 24;

interface CanvasStageProps {
  readonly labels: CanvasLabels;
  readonly snapshotPromise: Promise<CanvasSnapshot | null>;
}

function doNothing() {}

export function CanvasStage({ labels, snapshotPromise }: CanvasStageProps): React.JSX.Element {
  const [identity] = useState(loadPainterIdentity);
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const [canvasElement, setCanvasElement] = useState<HTMLCanvasElement | null>(null);
  const isStrokeCancelled = useRef(false);
  const lastErasedPosition = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const canvas = useSharedCanvas(identity);
  const { board } = canvas;
  const drawingTool = useDrawingTool();
  const { strokeStyle } = drawingTool;
  const { measured, move } = useCanvasView(surface);
  const peers = Array.from(canvas.peers.values());
  useSnapshotRefresh();
  useCanvasShortcuts({
    onRedo: canvas.redo,
    onResize: drawingTool.resize,
    onSelect: drawingTool.select,
    onUndo: canvas.undo,
  });

  useEffect(
    function attachBoard(): (() => void) | undefined {
      if (!canvasElement) return undefined;
      board.attach(canvasElement);
      return function detachBoard() {
        board.detach();
      };
    },
    [board, canvasElement],
  );

  const pointerHandlers = useCanvasPointers({
    onCancelStroke() {
      isStrokeCancelled.current = true;
      lastErasedPosition.current = null;
      canvas.getLiveSender()?.finishStroke();
      if (strokeStyle.tool === "eraser") board.scheduleRepaint();
    },
    onEndStroke() {
      lastErasedPosition.current = null;
      canvas.getLiveSender()?.finishStroke();
    },
    onMove(position) {
      canvas.getLiveSender()?.moveTo(position);
      const previous = lastErasedPosition.current;
      if (!previous || !position) return;
      board.previewErasing(
        [
          [previous.x, previous.y, 0.5],
          [position.x, position.y, 0.5],
        ],
        strokeStyle.size,
      );
      lastErasedPosition.current = position;
    },
    onMoveView: move,
    onStartStroke(position) {
      isStrokeCancelled.current = false;
      const sender = canvas.getLiveSender();
      sender?.startStroke(strokeStyle);
      sender?.moveTo(position);
      if (strokeStyle.tool === "eraser") lastErasedPosition.current = position;
    },
    view: measured?.view,
  });

  const drawing: DrawingController = {
    begin: doNothing,
    canRedo: canvas.canRedo,
    canUndo: canvas.canUndo,
    clear: doNothing,
    commit<Item extends Stroke>(strokes: readonly Readonly<Item>[]) {
      const stroke = strokes.at(-1);
      if (stroke && !isStrokeCancelled.current) canvas.addStroke(stroke);
    },
    end: doNothing,
    redo: canvas.redo,
    reset: doNothing,
    strokes: [],
    undo: canvas.undo,
    update: doNothing,
  };

  return (
    <>
      <div
        ref={setSurface}
        role="application"
        aria-label={labels.drawingArea}
        className="absolute inset-0 touch-none overflow-hidden"
        {...pointerHandlers}
      >
        {measured ? (
          <div
            className="absolute top-0 left-0 bg-white shadow-ios-panel"
            style={{
              backgroundImage: "radial-gradient(circle, rgb(0 0 0 / 0.13) 1px, transparent 1.2px)",
              backgroundSize: `${dotSpacing * measured.view.scale}px ${dotSpacing * measured.view.scale}px`,
              height: boardSize.h * measured.view.scale,
              transform: `translate(${measured.view.x}px, ${measured.view.y}px)`,
              width: boardSize.w * measured.view.scale,
            }}
          >
            <canvas
              {...canvasPixelSize}
              ref={setCanvasElement}
              className="absolute inset-0 size-full"
            />
            <svg
              viewBox={`0 0 ${boardSize.w} ${boardSize.h}`}
              className="pointer-events-none absolute inset-0 size-full"
              aria-hidden="true"
            >
              {peers.map(function renderStroke(peer) {
                return peer.stroke ? <PeerStroke key={peer.id} stroke={peer.stroke} /> : null;
              })}
            </svg>
            <DrawSurface
              drawing={drawing}
              board={boardSize}
              background="transparent"
              tool={drawingTool.surfaceTool}
              className="absolute inset-0"
            />
            <div className="pointer-events-none absolute inset-0">
              {peers.map(function renderPointer(peer) {
                return <PeerPointer key={peer.id} peer={peer} scale={measured.view.scale} />;
              })}
            </div>
          </div>
        ) : null}
      </div>
      <div className="pointer-events-none absolute top-0 right-0 z-10 flex max-w-[calc(100%-5rem)] flex-col items-end gap-2 pt-safe-plus-3 pr-4">
        <PresencePill identity={identity} labels={labels} peers={peers} />
        {canvas.isSaveDelayed ? <CanvasNotice>{labels.saveDelayed}</CanvasNotice> : null}
        <Suspense>
          <SnapshotReceiver
            failureLabel={labels.loadFailed}
            snapshotPromise={snapshotPromise}
            onSnapshot={canvas.applySnapshot}
          />
        </Suspense>
      </div>
      {measured ? (
        <CanvasToolbar
          canRedo={canvas.canRedo}
          canUndo={canvas.canUndo}
          inkFor={drawingTool.inkFor}
          size={measured.size}
          sizeLabel={labels.size}
          tool={drawingTool.tool}
          onChange={drawingTool.change}
          onRedo={canvas.redo}
          onSelect={drawingTool.select}
          onUndo={canvas.undo}
        />
      ) : null}
    </>
  );
}
