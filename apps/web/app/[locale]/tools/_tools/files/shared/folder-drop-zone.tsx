"use client";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

import type { PickedTree } from "./picked-file";

import { readDroppedItems } from "./read-dropped-items";

interface FolderDropZoneProps {
  label: string;
  onDrop: (tree: PickedTree) => void;
}

/**
 * Accepts files and whole folders dropped anywhere on the screen, keeping each file's path,
 * and outlines the screen while something is dragged over it.
 */
export function FolderDropZone({ label, onDrop }: FolderDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const receiveTree = useEffectEvent(onDrop);

  useEffect(function acceptItemsDroppedOnScreen() {
    let dragDepth = 0;

    function handleDragEnter(event: DragEvent) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      setIsDragging(true);
    }

    function handleDragOver(event: DragEvent) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }

    function handleDragLeave(event: DragEvent) {
      if (!carriesFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setIsDragging(false);
    }

    function handleDrop(event: DragEvent) {
      if (!carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      dragDepth = 0;
      setIsDragging(false);
      void readDroppedItems(event.dataTransfer).then(function deliverTree(tree) {
        if (tree.files.length > 0 || tree.emptyFolders.length > 0) receiveTree(tree);
        return undefined;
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

function carriesFiles(event: DragEvent) {
  return event.dataTransfer?.types.includes("Files") ?? false;
}
