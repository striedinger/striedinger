"use client";
import type * as React from "react";
import type { MouseEvent, PointerEvent } from "react";

import { CameraIcon } from "@workspace/icons/camera-icon";
import { ChecklistIcon } from "@workspace/icons/checklist-icon";
import { TextFormatIcon } from "@workspace/icons/text-format-icon";

import type { IosMenuSection } from "../../../components/ios/ios-menu";
import type { ReadonlyValue } from "../../../lib/values";
import type { NotesMessages } from "./types";

import { IosBarButton } from "../../../components/ios/ios-bar-button";
import { IosGlassGroup } from "../../../components/ios/ios-glass-group";
import { IosMenu } from "../../../components/ios/ios-menu";

interface NoteFormatControlsProps {
  readonly className?: string;
  readonly editingControlHandlers: {
    readonly onMouseDown: <EventType extends MouseEvent<HTMLElement>>(
      event: Readonly<EventType>,
    ) => void;
    readonly onPointerDown: <EventType extends PointerEvent<HTMLElement>>(
      event: Readonly<EventType>,
    ) => void;
  };
  readonly isEditing: boolean;
  readonly isFormatOpen: boolean;
  readonly messages: NotesMessages;
  readonly menuSide: "top" | "bottom";
  readonly onAddChecklist: () => void;
  readonly onPrepareFormat: () => void;
  readonly onToggleFormat: () => void;
  readonly photoMenuSections: readonly IosMenuSection[];
}

export function NoteFormatControls<Props extends NoteFormatControlsProps>(
  input: ReadonlyValue<Props>,
): React.JSX.Element {
  const {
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
  }: NoteFormatControlsProps = input;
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
