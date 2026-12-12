"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

import type { PickedTree } from "./picked-file";

import { consumeResult } from "../../../../../../lib/consume-result";
import { readDroppedItems } from "./read-dropped-items";

interface FolderDropZoneProps {
  readonly label: string;
  readonly onDrop: <InputTree extends PickedTree>(tree: Readonly<InputTree>) => void;
}

export function FolderDropZone({ label, onDrop }: FolderDropZoneProps): React.JSX.Element {
  const [isDragging, setIsDragging] = useState(false);
  const receiveTree = useEffectEvent(onDrop);

  useEffect(function acceptItemsDroppedOnScreen() {
    let dragDepth = 0;

    function handleDragEnter<EventType extends DragEvent>(event: Readonly<EventType>) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      setIsDragging(true);
    }

    function handleDragOver<EventType extends DragEvent>(event: Readonly<EventType>) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }

    function handleDragLeave<EventType extends DragEvent>(event: Readonly<EventType>) {
      if (!carriesFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setIsDragging(false);
    }

    function handleDrop<EventType extends DragEvent>(event: Readonly<EventType>) {
      if (!carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      dragDepth = 0;
      setIsDragging(false);
      void consumeResult(readDroppedItems(event.dataTransfer), function deliverTree<
        TreeType extends PickedTree,
      >(tree: Readonly<TreeType>) {
        if (tree.files.length > 0 || tree.emptyFolders.length > 0) receiveTree(tree);
      });
    }

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);
    return function stopAcceptingItems() {
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  return (
    <div
      aria-hidden={!isDragging}
      className={cn(
        "pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-3 rounded-ios-sheet border-2 border-dashed border-ios-tint bg-ios-tint/10 backdrop-blur-[6px] transition-opacity duration-200 motion-reduce:transition-none",
        isDragging ? "opacity-100" : "opacity-0",
      )}
    >
      <span className="flex size-16 items-center justify-center rounded-full bg-ios-tint text-white [&_svg]:size-8">
        <PlusIcon strokeWidth={2.6} />
      </span>
      <Text className="text-ios-title3 font-semibold text-ios-label">{label}</Text>
    </div>
  );
}

function carriesFiles<EventType extends DragEvent>(event: Readonly<EventType>) {
  return event.dataTransfer?.types.includes("Files") ?? false;
}
