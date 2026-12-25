import { type ToolId, PENS } from "drawesome";
import { useEffect, useEffectEvent } from "react";

interface CanvasShortcuts {
  readonly onRedo: () => void;
  readonly onResize: (delta: number) => void;
  readonly onSelect: (id: ToolId) => void;
  readonly onUndo: () => void;
}

function isTypingOrInDialog(target: EventTarget | null) {
  return (
    target instanceof Element &&
    target.closest('input:not([type="range"]), textarea, [role="dialog"]') !== null
  );
}

export function useCanvasShortcuts({ onRedo, onResize, onSelect, onUndo }: CanvasShortcuts) {
  const handleKey = useEffectEvent(function handleKey<EventType extends KeyboardEvent>(
    event: Readonly<EventType>,
  ) {
    if (event.defaultPrevented || event.altKey || isTypingOrInDialog(event.target)) return;
    const key = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey) {
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) onRedo();
      else onUndo();
      return;
    }
    if (key === "[") onResize(-1);
    else if (key === "]") onResize(1);
    else if (key === "e") onSelect("eraser");
    else {
      const pen = PENS.find(function hasShortcut(candidate: { readonly key: string }) {
        return candidate.key === key;
      });
      if (pen) onSelect(pen.id);
    }
  });

  useEffect(function listenForShortcuts() {
    function handleKeyDown<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
      handleKey(event);
    }
    window.addEventListener("keydown", handleKeyDown);
    return function stopListening() {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
