import type { Stroke } from "drawesome";

import { useCallback, useRef, useState } from "react";

import type { PainterIdentity } from "./painter-identity";

import { OperationSaver } from "./operation-saver";
import { saveCanvasOperations } from "./save-canvas-operations";
import {
  type CanvasOperation,
  type CanvasSnapshot,
  type SharedStroke,
  createSharedStroke,
} from "./shared-stroke";
import { StrokeBoard } from "./stroke-board";
import { useCanvasRoom } from "./use-canvas-room";

const maximumUndoSteps = 100;

interface StrokeHistory {
  readonly redo: readonly SharedStroke[];
  readonly undo: readonly SharedStroke[];
}

export function useSharedCanvas(identity: PainterIdentity) {
  const [board] = useState(createStrokeBoard);
  const [history, setHistory] = useState<StrokeHistory>({ redo: [], undo: [] });
  const [isSaveDelayed, setIsSaveDelayed] = useState(false);
  const [saver] = useState(function createSaver() {
    return new OperationSaver({ onStatusChange: setIsSaveDelayed, save: saveCanvasOperations });
  });
  const clockOffset = useRef(0);
  const { getLiveSender, peers, shareOperation } = useCanvasRoom(board, identity);

  const applySnapshot = useCallback(
    function applySnapshot(snapshot: CanvasSnapshot) {
      clockOffset.current = snapshot.now - Date.now();
      board.apply(snapshot.operations);
    },
    [board],
  );

  function publish(operation: CanvasOperation) {
    board.apply([operation]);
    shareOperation(operation);
    saver.add(operation);
  }

  function readNextOrder() {
    return board.nextOrder(Date.now() + clockOffset.current);
  }

  function addStroke<StrokeType extends Stroke>(stroke: Readonly<StrokeType>) {
    const sharedStroke = createSharedStroke(stroke, readNextOrder());
    publish({ stroke: sharedStroke, type: "add" });
    setHistory({ redo: [], undo: [...history.undo, sharedStroke].slice(-maximumUndoSteps) });
  }

  function undo() {
    const stroke = history.undo.at(-1);
    if (!stroke) return;
    publish({ id: stroke.id, type: "remove" });
    setHistory({ redo: [...history.redo, stroke], undo: history.undo.slice(0, -1) });
  }

  function redo() {
    const stroke = history.redo.at(-1);
    if (!stroke) return;
    const restoredStroke = { ...stroke, id: crypto.randomUUID(), order: readNextOrder() };
    publish({ stroke: restoredStroke, type: "add" });
    setHistory({ redo: history.redo.slice(0, -1), undo: [...history.undo, restoredStroke] });
  }

  return {
    addStroke,
    applySnapshot,
    board,
    canRedo: history.redo.length > 0,
    canUndo: history.undo.length > 0,
    getLiveSender,
    isSaveDelayed,
    peers,
    redo,
    undo,
  };
}

function createStrokeBoard() {
  return new StrokeBoard();
}
