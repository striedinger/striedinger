"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useId, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodePlaygroundMessageKey } from "./code-playground-messages";
import type { PlaygroundConsoleEntry } from "./playground-console";
import type { PlaygroundSource } from "./playground-document";
import type { PlaygroundTemplateId } from "./playground-templates";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { PlaygroundConsole } from "./playground-console";
import {
  buildPlaygroundDocument,
  buildStandaloneDocument,
  isPlaygroundConsoleMessage,
} from "./playground-document";
import { playgroundTemplateIds, playgroundTemplates } from "./playground-templates";

interface CodePlaygroundProps {
  readonly messages: ToolMessages<CodePlaygroundMessageKey>;
}

type EditorLanguage = keyof PlaygroundSource;

interface PlaygroundRun {
  readonly number: number;
  readonly source: PlaygroundSource;
}

const maximumSourceLength = 200_000;
const maximumConsoleEntries = 500;
const autoRunDelayMilliseconds = 700;

const editorLabels: Readonly<Record<EditorLanguage, string>> = {
  html: "HTML",
  css: "CSS",
  js: "JavaScript",
};

export function CodePlayground({ messages }: CodePlaygroundProps): React.JSX.Element {
  const channelPrefix = useId();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const nextEntryIdRef = useRef(0);
  const lastRunSourceRef = useRef<PlaygroundSource>(playgroundTemplates.blank);
  const [templateId, setTemplateId] = useState<PlaygroundTemplateId>("blank");
  const [source, setSource] = useState<PlaygroundSource>(playgroundTemplates.blank);
  const [editor, setEditor] = useState<EditorLanguage>("html");
  const [isAutoRun, setIsAutoRun] = useState(true);
  const [run, setRun] = useState<PlaygroundRun>({ number: 0, source: playgroundTemplates.blank });
  const [entries, setEntries] = useState<PlaygroundConsoleEntry[]>([]);
  const channel = `${channelPrefix}-${run.number}`;
  const templateLabels: Readonly<Record<PlaygroundTemplateId, string>> = {
    blank: messages.Blank,
    flexbox: messages.Flexbox,
    canvas: messages.Canvas,
  };

  function startRun(nextSource: PlaygroundSource) {
    lastRunSourceRef.current = nextSource;
    setEntries([]);
    setRun(function nextRun(current) {
      return { number: current.number + 1, source: nextSource };
    });
  }

  useEffect(
    function scheduleAutoRun(): (() => void) | undefined {
      if (!isAutoRun || lastRunSourceRef.current === source) return undefined;
      const timeoutId = window.setTimeout(function runLatest() {
        lastRunSourceRef.current = source;
        setEntries([]);
        setRun(function nextRun(current) {
          return { number: current.number + 1, source };
        });
      }, autoRunDelayMilliseconds);
      return function cancelAutoRun() {
        window.clearTimeout(timeoutId);
      };
    },
    [isAutoRun, source],
  );

  useEffect(
    function listenToConsole() {
      let pendingEntries: PlaygroundConsoleEntry[] = [];
      let frameId: number | undefined;

      function flushEntries() {
        frameId = undefined;
        const flushed = pendingEntries;
        pendingEntries = [];
        setEntries(function addEntries<Item extends PlaygroundConsoleEntry>(
          current: readonly Readonly<Item>[],
        ) {
          return [...current, ...flushed].slice(-maximumConsoleEntries);
        });
      }

      function receiveMessage<EventType extends MessageEvent<unknown>>(event: Readonly<EventType>) {
        const frameWindow = iframeRef.current?.contentWindow;
        if (!frameWindow || event.source !== frameWindow) return;
        if (!isPlaygroundConsoleMessage(event.data, channel)) return;
        const { args, level } = event.data;
        const id = nextEntryIdRef.current;
        nextEntryIdRef.current += 1;
        pendingEntries.push({ args, id, level });
        if (pendingEntries.length > 2 * maximumConsoleEntries) {
          pendingEntries = pendingEntries.slice(-maximumConsoleEntries);
        }
        frameId ??= requestAnimationFrame(flushEntries);
      }
      window.addEventListener("message", receiveMessage);
      return function stopListening() {
        window.removeEventListener("message", receiveMessage);
        if (frameId !== undefined) cancelAnimationFrame(frameId);
      };
    },
    [channel],
  );

  function loadTemplate(nextTemplateId: PlaygroundTemplateId) {
    setTemplateId(nextTemplateId);
    setSource(playgroundTemplates[nextTemplateId]);
    startRun(playgroundTemplates[nextTemplateId]);
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Template}
          value={templateId}
          options={playgroundTemplateIds.map(function toOption(id) {
            return { value: id, label: templateLabels[id] };
          })}
          onChange={loadTemplate}
        />
        <IosSwitchRow
          label={messages["Auto-run"]}
          checked={isAutoRun}
          onCheckedChange={setIsAutoRun}
        />
      </IosListSection>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <IosSegmentedControl
            label={messages.Editor}
            value={editor}
            options={(["html", "css", "js"] as const).map(function toOption(language) {
              return { value: language, label: editorLabels[language] };
            })}
            onChange={setEditor}
          />
          <ToolTextPane
            heading={editorLabels[editor]}
            value={source[editor]}
            maxLength={maximumSourceLength}
            monospace
            size="lg"
            onChange={function updateSource(value) {
              setSource(function applyChange(current) {
                return { ...current, [editor]: value };
              });
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={cn(iosFilledButtonClassName, "h-10 px-5")}
              onClick={function runNow() {
                startRun(source);
              }}
            >
              {messages.Run}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function downloadPage() {
                downloadBlob(
                  new Blob([buildStandaloneDocument(source)], { type: "text/html" }),
                  "playground.html",
                );
              }}
            >
              {messages.Download}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function resetTemplate() {
                loadTemplate(templateId);
              }}
            >
              {messages.Reset}
            </button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Text as="h2" className="px-5 text-ios-footnote text-ios-secondary-label uppercase">
            {messages.Preview}
          </Text>
          <iframe
            key={channel}
            ref={iframeRef}
            title={messages["Preview of your code"]}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={buildPlaygroundDocument(run.source, channel)}
            className="h-88 w-full rounded-ios-xl border-0 bg-white lg:h-128"
          />
        </div>
      </div>
      <PlaygroundConsole
        heading={messages.Console}
        clearLabel={messages.Clear}
        emptyLabel={messages["No console output yet."]}
        entries={entries}
        onClear={function clearConsole() {
          setEntries([]);
        }}
      />
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {
          messages[
            "Run updates the preview; with auto-run on, it updates shortly after you stop typing."
          ]
        }{" "}
        {
          messages[
            "Code runs in a sandboxed frame that cannot reach the network, this page, or your data."
          ]
        }{" "}
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
