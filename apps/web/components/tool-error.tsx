"use client";
import type * as React from "react";

import { default as Link } from "next/link";
import { useEffect } from "react";

import { hasText } from "../lib/values";
import { useErrorMessages } from "./use-error-messages";

interface ToolErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly retry: () => void;
}

export function ToolError<Props extends ToolErrorProps>({
  error,
  retry,
}: Readonly<Props>): React.JSX.Element {
  const messages = useErrorMessages();
  useEffect(
    function reportUnexpectedError() {
      globalThis.reportError(error);
    },
    [error],
  );

  return (
    <main className="flex min-h-svh items-center justify-center px-6 py-16 font-sans">
      <section
        role="alert"
        className="flex w-full max-w-2xl flex-col items-start gap-5 rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-10"
      >
        <div
          aria-hidden="true"
          className="flex size-11 items-center justify-center rounded-xl bg-destructive/10 text-xl text-destructive"
        >
          !
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-foreground">{messages.title}</h1>
          <p className="max-w-xl leading-relaxed text-muted-foreground">{messages.description}</p>
          {hasText(error.digest) ? (
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {messages.reference.replace("{digest}", error.digest)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity duration-150 outline-none hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/35 motion-reduce:transition-none"
            onClick={retry}
          >
            {messages.retry}
          </button>

          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-md border border-input bg-card px-4 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35 motion-reduce:transition-none"
          >
            {messages.home}
          </Link>
        </div>
      </section>
    </main>
  );
}

export type { ToolErrorProps };
