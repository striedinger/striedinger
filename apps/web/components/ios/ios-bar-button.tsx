import type * as React from "react";
import type { ComponentPropsWithRef } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { isValidElement } from "react";

import type { ReadonlyValue } from "../../lib/values";

import { iosGlassClassName } from "./ios-glass";

type IosBarButtonVariant = "glass" | "prominent" | "plain";

type IosBarButtonProps = ComponentPropsWithRef<"button"> & {
  readonly variant?: IosBarButtonVariant;
};

export function IosBarButton<InputProps extends IosBarButtonProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const {
    children,
    className,
    type = "button",
    variant = "glass",
    ...props
  }: IosBarButtonProps = input;
  const isSymbolOnly = isValidElement(children);

  return (
    <button
      type={type === "submit" ? "submit" : type === "reset" ? "reset" : "button"}
      className={cn(
        "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-ios-body font-medium whitespace-nowrap text-ios-label transition-[transform,opacity] duration-150 outline-none select-none hover:brightness-[0.97] focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-[0.92] disabled:text-ios-tertiary-label motion-reduce:transition-none dark:hover:brightness-110 [&_svg]:size-5.25 [&_svg]:shrink-0",
        isSymbolOnly ? "w-11 px-0" : "px-4",
        variant === "glass" && iosGlassClassName,
        variant === "prominent" && "bg-ios-tint text-white shadow-ios-button dark:text-black",
        variant === "plain" && "text-ios-tint active:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
