"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useFormStatus } from "react-dom";

import { iosFilledButtonClassName } from "./ios-button-styles";

interface IosSubmitButtonProps {
  readonly checkingLabel: string;
  readonly label: string;
}

export function IosSubmitButton({ checkingLabel, label }: IosSubmitButtonProps): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={cn(iosFilledButtonClassName, "w-full")}
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
        />
      ) : null}
      {pending ? checkingLabel : label}
    </button>
  );
}
