"use client";
import type * as React from "react";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { cn } from "@workspace/ui/lib/utils";
import { useId, useRef } from "react";

import { hasText } from "../../lib/values";
import { useOpenAfterMount } from "../use-open-after-mount";
import { iosStrongGlassClassName } from "./ios-glass";
import { useIosPortalContainer } from "./ios-portal-container";

interface IosAlertAction {
  readonly disabled?: boolean;
  readonly label: string;
  readonly onSelect: () => void;
  readonly role: "cancel" | "default" | "destructive";
  readonly preferred?: boolean;
}

interface IosAlertTextField {
  readonly label: string;
  readonly onValueChange: (value: string) => void;
  readonly placeholder?: string;
  readonly value: string;
}

export interface IosAlertProps {
  readonly actions: readonly IosAlertAction[];
  readonly message?: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
  readonly textField?: IosAlertTextField;
  readonly title: string;
}

export function IosAlertDialog({
  actions,
  message,
  onOpenChange,
  open,
  textField,
  title,
}: IosAlertProps): React.JSX.Element {
  const portalContainer = useIosPortalContainer();
  const isOpen = useOpenAfterMount(open);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const stacksActions = actions.length > 2;
  const preferredAction = actions.find(function isPreferred(action) {
    return (action.preferred ?? false) && !(action.disabled ?? false);
  });

  return (
    <AlertDialog.Root open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={portalContainer}>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/25 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none dark:bg-black/45" />
        <AlertDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <AlertDialog.Popup
            initialFocus={textField ? inputRef : true}
            className={cn(
              "w-[min(300px,calc(100vw-48px))] rounded-ios-2xl p-5.5 text-left text-ios-label transition-[scale,opacity] duration-300 ease-ios-bounce outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:scale-[1.12] data-starting-style:opacity-0 motion-reduce:transition-none",
              iosStrongGlassClassName,
            )}
          >
            <form
              className="flex flex-col gap-5"
              onSubmit={function submitPreferredAction(event: {
                readonly preventDefault: () => void;
              }) {
                event.preventDefault();
                preferredAction?.onSelect();
              }}
            >
              <div className="flex flex-col gap-1">
                <AlertDialog.Title className="text-ios-body font-semibold">
                  {title}
                </AlertDialog.Title>
                {hasText(message) ? (
                  <AlertDialog.Description className="text-ios-subheadline text-ios-label/80">
                    {message}
                  </AlertDialog.Description>
                ) : null}
                {textField ? (
                  <>
                    <label htmlFor={inputId} className="sr-only">
                      {textField.label}
                    </label>
                    <input
                      ref={inputRef}
                      id={inputId}
                      autoComplete="off"
                      value={textField.value}
                      placeholder={textField.placeholder}
                      onChange={function updateValue(event: {
                        readonly currentTarget: { readonly value: string };
                      }) {
                        textField.onValueChange(event.currentTarget.value);
                      }}
                      className="mt-3 h-11 w-full rounded-full bg-ios-tertiary-fill px-4 text-ios-callout text-ios-label outline-none placeholder:text-ios-tertiary-label focus:ring-2 focus:ring-ios-tint/70"
                    />
                  </>
                ) : null}
              </div>
              <div
                className={cn(
                  "grid gap-2",
                  stacksActions
                    ? "grid-cols-1"
                    : actions.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-1",
                )}
              >
                {actions.map(function renderAction(action) {
                  return (
                    <button
                      key={action.label}
                      type={action === preferredAction ? "submit" : "button"}
                      disabled={action.disabled}
                      onClick={
                        action === preferredAction
                          ? undefined
                          : function selectAction() {
                              action.onSelect();
                            }
                      }
                      className={cn(
                        "h-12 truncate rounded-full bg-ios-fill px-3 text-ios-body font-medium text-ios-label transition-transform duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-95 disabled:opacity-40 motion-reduce:transition-none",
                        action.role === "destructive" && "text-ios-red",
                        (action.preferred ?? false) &&
                          "bg-ios-tint font-semibold text-white dark:text-black",
                      )}
                    >
                      {action.label}
                    </button>
                  );
                })}
              </div>
            </form>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
