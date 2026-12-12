"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ChatLabels } from "./types";

import { getDisplayNames } from "../../../lib/intl-cache";
import { findTranslatableLanguage } from "../../../lib/on-device-ai/find-translatable-language";
import { monitorDownload } from "../../../lib/on-device-ai/on-device-ai-session";
import { retainTranslators, translateMessage } from "./message-translation-service";

interface MessageTranslationProps {
  readonly labels: ChatLabels;
  readonly locale: string;
  readonly text: string;
}

const minimumDetectableCharacters = 12;

type TranslationState =
  | { readonly kind: "none" }
  | { readonly kind: "offer"; readonly sourceLanguage: string }
  | {
      readonly kind: "translating";
      readonly progress: number | null;
      readonly sourceLanguage: string;
    }
  | { readonly kind: "translated"; readonly sourceLanguage: string; readonly text: string };

export function MessageTranslation({
  labels,
  locale,
  text,
}: MessageTranslationProps): React.JSX.Element | null {
  const [state, setState] = useState<TranslationState>({ kind: "none" });

  useEffect(function holdTranslators() {
    return retainTranslators();
  }, []);

  useEffect(
    function translateWhenForeign() {
      const controller = new AbortController();
      async function translate() {
        if (text.trim().length < minimumDetectableCharacters) return;
        const language = await findTranslatableLanguage(text, locale);
        controller.signal.throwIfAborted();
        if (!language) return;
        if (!language.isReady) {
          setState({ kind: "offer", sourceLanguage: language.sourceLanguage });
          return;
        }
        const translatedText = await translateMessage(text, language.sourceLanguage, locale);
        controller.signal.throwIfAborted();
        setState({
          kind: "translated",
          sourceLanguage: language.sourceLanguage,
          text: translatedText,
        });
      }
      translate().catch(function stayUntranslated() {
        if (!controller.signal.aborted) setState({ kind: "none" });
      });
      return function ignoreStaleTranslation() {
        controller.abort();
      };
    },
    [locale, text],
  );

  if (state.kind === "none") return null;
  const languageName =
    getDisplayNames(locale, { type: "language" }).of(state.sourceLanguage) ?? state.sourceLanguage;

  async function downloadAndTranslate(sourceLanguage: string) {
    setState({ kind: "translating", progress: null, sourceLanguage });
    try {
      const translatedText = await translateMessage(
        text,
        sourceLanguage,
        locale,
        monitorDownload(function showProgress(progress) {
          setState({ kind: "translating", progress, sourceLanguage });
        }),
      );
      setState({ kind: "translated", sourceLanguage, text: translatedText });
    } catch {
      setState({ kind: "offer", sourceLanguage });
    }
  }

  if (state.kind === "offer" || state.kind === "translating") {
    return (
      <button
        type="button"
        disabled={state.kind === "translating"}
        className="px-3 pt-1 text-ios-caption1 font-semibold text-ios-tint outline-none select-none focus-visible:underline active:opacity-50 disabled:text-ios-secondary-label"
        onClick={function translateOnRequest() {
          void downloadAndTranslate(state.sourceLanguage);
        }}
      >
        {state.kind === "translating"
          ? state.progress !== null && state.progress > 0 && state.progress < 1
            ? labels.downloadingTranslation.replace(
                "{percent}",
                `${Math.round(state.progress * 100)}%`,
              )
            : labels.translating
          : labels.translateFrom.replace("{language}", languageName)}
      </button>
    );
  }

  return (
    <div className="flex max-w-[min(75%,30rem)] flex-col items-start gap-0.5 pt-1">
      <Text
        lang={locale}
        className="rounded-ios-lg border border-ios-separator px-3 py-1.75 text-ios-body break-words whitespace-pre-wrap text-ios-label"
      >
        {state.text}
      </Text>
      <Text className="px-3 text-ios-caption2 text-ios-secondary-label">
        {labels.translatedFrom.replace("{language}", languageName)}
      </Text>
    </div>
  );
}
