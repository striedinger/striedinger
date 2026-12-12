"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

interface IosFileDropZoneProps {
  readonly label: string;
  readonly onFiles: (files: readonly File[]) => void;
}

export function IosFileDropZone({ label, onFiles }: IosFileDropZoneProps): React.JSX.Element {
  const [isDragging, setIsDragging] = useState(false);
  const receiveFiles = useEffectEvent(onFiles);

  useEffect(function acceptFilesDroppedOnScreen() {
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
      if (!carriesFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      setIsDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) receiveFiles(files);
    }

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);
    return function stopAcceptingFiles() {
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
      setIsDragging(false);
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
