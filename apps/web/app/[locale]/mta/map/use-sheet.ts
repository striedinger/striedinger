import { useEffect, useEffectEvent, useRef, useState } from "react";

import { createSheetController, type SheetController } from "./sheet-controller";

export function useSheet<ElementType extends HTMLElement>(
  controls: Readonly<ElementType> | null,
  contentKey: string,
  isOpen: boolean,
  onDismiss: () => void,
  onHidden: () => void,
) {
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const controller = useRef<SheetController | null>(null);
  const dismiss = useEffectEvent(onDismiss);
  const hide = useEffectEvent(onHidden);

  const startSheet = useEffectEvent(function startSheet() {
    if (isOpen) controller.current?.open();
    else onHidden();
  });

  useEffect(
    function controlSheet(): (() => void) | undefined {
      if (!sheet || !scroller) return undefined;
      const activeController = createSheetController<HTMLElement>(
        { sheet, scroller, controls },
        {
          onExpandedChange: setIsExpanded,
          onDismiss: function handleDismiss() {
            dismiss();
          },
          onHidden: function handleHidden() {
            hide();
          },
        },
      );
      controller.current = activeController;
      startSheet();
      return function releaseSheet() {
        activeController.destroy();
        controller.current = null;
      };
    },
    [sheet, scroller, controls],
  );

  useEffect(
    function showContent() {
      if (contentKey !== "" && isOpen) controller.current?.open();
      else controller.current?.close();
    },
    [contentKey, isOpen],
  );

  function toggle() {
    controller.current?.toggle();
  }

  return { setSheet, setScroller, isExpanded, toggle };
}
