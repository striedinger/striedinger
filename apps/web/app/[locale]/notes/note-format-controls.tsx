"use client";

import type { MouseEvent, PointerEvent } from "react";

import { CameraIcon } from "@workspace/icons/camera-icon";
import { ChecklistIcon } from "@workspace/icons/checklist-icon";
import { TextFormatIcon } from "@workspace/icons/text-format-icon";

import type { IosMenuSection } from "../../../components/ios/ios-menu";
import type { NotesMessages } from "./types";

import { IosBarButton } from "../../../components/ios/ios-bar-button";
import { IosGlassGroup } from "../../../components/ios/ios-glass-group";
import { IosMenu } from "../../../components/ios/ios-menu";

interface NoteFormatControlsProps {
  className?: string;
  editingControlHandlers: {
    onMouseDown: (event: MouseEvent<HTMLElement>) => void;
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  };
  isEditing: boolean;
  isFormatOpen: boolean;
  messages: NotesMessages;
  menuSide: "top" | "bottom";
  onAddChecklist: () => void;
  onPrepareFormat: () => void;
  onToggleFormat: () => void;
  photoMenuSections: IosMenuSection[];
}

export function NoteFormatControls({
  className,
  editingControlHandlers,
  isEditing,
  isFormatOpen,
  messages,
  menuSide,
  onAddChecklist,
  onPrepareFormat,
  onToggleFormat,
  photoMenuSections,
}: NoteFormatControlsProps) {
  return (
    <IosGlassGroup label={messages.Format} className={className}>
      {isEditing ? (
        <IosBarButton
          variant="plain"
          aria-label={messages.Format}
          aria-pressed={isFormatOpen}
          {...editingControlHandlers}
          onPointerEnter={onPrepareFormat}
          onFocus={onPrepareFormat}
          onClick={onToggleFormat}
        >
          <TextFormatIcon />
        </IosBarButton>
      ) : null}
      <IosBarButton
        variant="plain"
        aria-label={messages.Checklist}
        {...(isEditing ? editingControlHandlers : undefined)}
        onClick={onAddChecklist}
      >
        <ChecklistIcon />
      </IosBarButton>
      <IosMenu
        side={menuSide}
        align="center"
        sections={photoMenuSections}
        trigger={
          <IosBarButton variant="plain" aria-label={messages["Attach Photo"]}>
            <CameraIcon />
          </IosBarButton>
        }
      />
    </IosGlassGroup>
  );
}
