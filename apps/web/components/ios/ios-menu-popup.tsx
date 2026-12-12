"use client";
import type * as React from "react";
import type { RefObject } from "react";

import { Menu } from "@base-ui/react/menu";
import { CheckIcon } from "@workspace/icons/check-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { IosMenuSection, IosMenuVirtualAnchor } from "./ios-menu-types";

import { type ReadonlyValue, hasText } from "../../lib/values";
import { useOpenAfterMount } from "../use-open-after-mount";
import { iosStrongGlassClassName } from "./ios-glass";
import { useIosPortalContainer } from "./ios-portal-container";

interface IosMenuPopupProps {
  readonly align: "start" | "center" | "end";
  readonly anchor: RefObject<HTMLElement | null> | IosMenuVirtualAnchor | null;
  readonly finalFocus: RefObject<HTMLElement | null> | false;
  readonly onOpenChange: (open: boolean, timeStamp: number) => void;
  readonly open: boolean;
  readonly sections: readonly IosMenuSection[];
  readonly side: "top" | "bottom";
}

export function IosMenuPopup<Props extends IosMenuPopupProps>({
  align,
  anchor,
  finalFocus,
  onOpenChange,
  open,
  sections,
  side,
}: Readonly<Props>): React.JSX.Element {
  const portalContainer = useIosPortalContainer();
  const isOpen = useOpenAfterMount(open);
  const visibleSections = sections.filter(function hasActions<SectionType extends IosMenuSection>(
    section: Readonly<SectionType>,
  ) {
    return section.actions.length > 0;
  });
  const hasCheckableActions = visibleSections.some(function containsCheckable<
    SectionType extends IosMenuSection,
  >(section: Readonly<SectionType>) {
    return section.actions.some(function isCheckable<
      ActionType extends IosMenuSection["actions"][number],
    >(action: ReadonlyValue<ActionType>) {
      return action.checked !== undefined;
    });
  });

  return (
    <Menu.Root
      open={isOpen}
      onOpenChange={function updateOpen(
        nextOpen,
        eventDetails: { readonly event: { readonly timeStamp: number } },
      ) {
        onOpenChange(nextOpen, eventDetails.event.timeStamp);
      }}
    >
      <Menu.Portal container={portalContainer}>
        <Menu.Positioner
          anchor={anchor}
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className="z-50 outline-none"
        >
          <Menu.Popup
            finalFocus={finalFocus}
            className={cn(
              "max-h-(--available-height) w-65 origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-ios-2xl py-1.5 text-ios-label transition-[scale,opacity,filter] duration-300 ease-ios-bounce outline-none data-ending-style:scale-[0.8] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:scale-[0.5] data-starting-style:opacity-0 data-starting-style:blur-[6px] motion-reduce:transition-none",
              iosStrongGlassClassName,
            )}
          >
            {visibleSections.map(function renderSection<SectionType extends IosMenuSection>(
              section: Readonly<SectionType>,
              sectionIndex: number,
            ) {
              return (
                <Menu.Group
                  key={section.id}
                  className={cn(
                    sectionIndex > 0 &&
                      "relative mt-1.5 pt-1.5 before:absolute before:inset-x-4 before:top-0 before:h-px before:scale-y-50 before:bg-ios-separator",
                  )}
                >
                  {hasText(section.title) ? (
                    <Menu.GroupLabel className="px-5 pt-1.5 pb-1 text-ios-footnote font-medium text-ios-secondary-label">
                      {section.title}
                    </Menu.GroupLabel>
                  ) : null}
                  {section.actions.map(function renderAction<
                    ActionType extends IosMenuSection["actions"][number],
                  >(action: ReadonlyValue<ActionType>) {
                    return (
                      <Menu.Item
                        key={action.id}
                        disabled={action.disabled}
                        onClick={action.onSelect}
                        className={cn(
                          "relative mx-1.5 flex min-h-11 cursor-default items-center gap-3 rounded-ios-lg py-2.75 pr-3.5 text-ios-body outline-none select-none data-disabled:text-ios-tertiary-label data-highlighted:bg-ios-glass-lens [&_svg]:size-5 [&_svg]:shrink-0",
                          hasCheckableActions ? "pl-10" : "pl-3.5",
                          (action.destructive ?? false) && "text-ios-red",
                        )}
                      >
                        {(action.checked ?? false) ? (
                          <CheckIcon
                            className="absolute left-3 !size-4 text-ios-label"
                            strokeWidth={3}
                          />
                        ) : null}
                        <span className="min-w-0 flex-1">{action.label}</span>
                        {action.icon}
                      </Menu.Item>
                    );
                  })}
                </Menu.Group>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
