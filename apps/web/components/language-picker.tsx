"use client";
import type { Locale } from "@workspace/i18n";
import type * as React from "react";
import type { FocusEvent } from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { lazy, Suspense, useState } from "react";

import { localeNames } from "./locale-names";

interface LanguagePickerProps {
  readonly label: string;
  readonly locale: Locale;
}

interface Activation {
  readonly focus: boolean;
  readonly open: boolean;
}

function importLanguageSelect() {
  return import("./language-select");
}

function preloadSelect() {
  void importLanguageSelect();
}

const LanguageSelect = lazy(async function loadLanguageSelect() {
  const loaded = await importLanguageSelect();
  return { default: loaded.LanguageSelect };
});

export function LanguagePicker({ label, locale }: LanguagePickerProps): React.JSX.Element {
  const [activation, setActivation] = useState<Activation | null>(null);

  const placeholder = (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="listbox"
      className="flex h-8 w-32 cursor-pointer items-center justify-between gap-2 rounded-xl border border-input bg-card px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,background-color,border-color,box-shadow,transform] duration-150 outline-none hover:-translate-y-px hover:border-primary/25 hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/35 motion-reduce:transform-none motion-reduce:transition-none"
      onPointerEnter={preloadSelect}
      onTouchStart={preloadSelect}
      onFocus={function activateFromKeyboard<EventType extends FocusEvent<HTMLButtonElement>>(
        event: Readonly<EventType>,
      ) {
        preloadSelect();
        if (event.currentTarget.matches(":focus-visible")) {
          setActivation({ focus: true, open: false });
        }
      }}
      onClick={function activateAndOpen() {
        setActivation({ focus: true, open: true });
      }}
    >
      <span className="line-clamp-1">{localeNames[locale]}</span>
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none size-4 shrink-0 opacity-50"
      />
    </button>
  );

  return activation ? (
    <Suspense fallback={placeholder}>
      <LanguageSelect
        focusOnMount={activation.focus}
        label={label}
        locale={locale}
        openOnMount={activation.open}
      />
    </Suspense>
  ) : (
    placeholder
  );
}
