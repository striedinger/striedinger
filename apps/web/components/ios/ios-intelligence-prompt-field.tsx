"use client";
import type * as React from "react";
import type { SubmitEvent } from "react";

import { ArrowUpIcon } from "@workspace/icons/arrow-up-icon";
import { useState } from "react";

interface IosIntelligencePromptFieldProps {
  readonly disabled?: boolean;
  readonly label: string;
  readonly onSubmit: (request: string) => void;
  readonly placeholder: string;
  readonly submitLabel: string;
}

export function IosIntelligencePromptField({
  disabled = false,
  label,
  onSubmit,
  placeholder,
  submitLabel,
}: IosIntelligencePromptFieldProps): React.JSX.Element {
  const [request, setRequest] = useState("");
  const trimmedRequest = request.trim();

  function submitRequest<EventType extends SubmitEvent<HTMLFormElement>>(
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    if (!trimmedRequest || disabled) return;
    onSubmit(trimmedRequest);
  }

  return (
    <form
      onSubmit={submitRequest}
      className="flex h-11 items-center gap-1 rounded-full bg-ios-fill py-1 pr-1 pl-4 focus-within:ring-2 focus-within:ring-ios-tint/35"
    >
      <input
        type="text"
        value={request}
        onChange={function updateRequest(event: {
          readonly currentTarget: { readonly value: string };
        }) {
          setRequest(event.currentTarget.value);
        }}
        aria-label={label}
        placeholder={placeholder}
        maxLength={500}
        enterKeyHint="send"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-ios-body text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label"
      />
      <button
        type="submit"
        aria-label={submitLabel}
        disabled={!trimmedRequest || disabled}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ios-tint text-white transition-[transform,opacity] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-90 disabled:opacity-30 disabled:active:scale-100 motion-reduce:transition-none dark:text-black [&_svg]:size-4.5"
      >
        <ArrowUpIcon strokeWidth={2.6} />
      </button>
    </form>
  );
}
