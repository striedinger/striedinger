"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { KeyValueRow } from "../web-shared/key-value-row";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { RequestDraft } from "./request-model";
import type { HttpResponseResult } from "./send-request";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { KeyValueRowsEditor } from "../web-shared/key-value-rows-editor";
import { CurlImportSection } from "./curl-import-section";
import { RequestAuthSection } from "./request-auth-section";
import { RequestBodySection } from "./request-body-section";
import { RequestCodePanel } from "./request-code-panel";
import { createEmptyDraft, httpMethods, resolveRequest } from "./request-model";
import { ResponsePanel } from "./response-panel";
import { sendRequest } from "./send-request";

interface HttpRequestProps {
  readonly locale: string;
  readonly messages: ToolMessages<HttpRequestMessageKey>;
}

type RequestTab = "params" | "headers" | "auth" | "body";

type SendState =
  | { readonly status: "idle" }
  | { readonly status: "sending" }
  | { readonly status: "done"; readonly response: HttpResponseResult }
  | { readonly status: "failed"; readonly reason: "network" | "aborted" };

function isHttpUrl(url: string) {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function isAbortError(error: unknown) {
  return (
    error instanceof DOMException && (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

export function HttpRequest({ locale, messages }: HttpRequestProps): React.JSX.Element {
  const [draft, setDraft] = useState<RequestDraft>(createEmptyDraft);
  const [tab, setTab] = useState<RequestTab>("params");
  const [sendState, setSendState] = useState<SendState>({ status: "idle" });
  const abortControllerRef = useRef<AbortController | null>(null);
  const request = resolveRequest(draft);
  const hasValidUrl = isHttpUrl(request.url);
  const methodOptions = [
    ...httpMethods,
    ...(httpMethods.some(function matches(method) {
      return method === draft.method;
    })
      ? []
      : [draft.method]),
  ].map(function toOption(method) {
    return { value: method, label: method };
  });
  useEffect(function abortOnUnmount() {
    return function abortPending() {
      abortControllerRef.current?.abort();
    };
  }, []);

  function updateDraft(change: Partial<RequestDraft>) {
    setDraft(function applyChange(current) {
      return { ...current, ...change };
    });
  }

  async function send() {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setSendState({ status: "sending" });
    try {
      const response = await sendRequest(request, controller.signal);
      if (controller.signal.aborted) {
        if (abortControllerRef.current === controller) {
          setSendState({ status: "failed", reason: "aborted" });
        }
        return;
      }
      setSendState({ status: "done", response });
    } catch (error) {
      if (abortControllerRef.current !== controller) return;
      setSendState({ status: "failed", reason: isAbortError(error) ? "aborted" : "network" });
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
    }
  }

  function cancel() {
    abortControllerRef.current?.abort();
  }

  const isSending = sendState.status === "sending";
  const rowLabels = {
    enabled: messages.Enabled,
    key: messages.Name,
    remove: messages.Remove,
    value: messages.Value,
  };

  return (
    <>
      <CurlImportSection
        messages={messages}
        onImport={function importDraft(importedDraft) {
          setDraft(importedDraft);
          setTab(importedDraft.bodyType === "none" ? "params" : "body");
        }}
      />
      <IosListSection
        className="px-0"
        header={messages.Request}
        footer={
          hasValidUrl ? undefined : messages["Enter a URL that starts with http:// or https://."]
        }
      >
        <ToolSelectRow
          label={messages.Method}
          value={draft.method}
          options={methodOptions}
          onChange={function updateMethod(method) {
            updateDraft({ method });
          }}
        />
        <ToolTextInputRow
          label={messages.URL}
          type="url"
          monospace
          value={draft.url}
          placeholder="https://api.example.com/items"
          onChange={function updateUrl(url) {
            updateDraft({ url });
          }}
        />
      </IosListSection>
      <IosSegmentedControl
        label={messages.Request}
        value={tab}
        options={[
          { value: "params", label: messages.Params },
          { value: "headers", label: messages.Headers },
          { value: "auth", label: messages.Auth },
          { value: "body", label: messages.Body },
        ]}
        onChange={setTab}
      />
      {tab === "params" ? (
        <KeyValueRowsEditor
          heading={messages["Query parameters"]}
          rows={draft.params}
          labels={{ ...rowLabels, add: messages["Add parameter"] }}
          onChange={function updateParams(params: readonly KeyValueRow[]) {
            updateDraft({ params });
          }}
        />
      ) : null}
      {tab === "headers" ? (
        <KeyValueRowsEditor
          heading={messages["Request headers"]}
          rows={draft.headers}
          footer={
            messages[
              "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page."
            ]
          }
          labels={{ ...rowLabels, add: messages["Add header"] }}
          onChange={function updateHeaders(headers: readonly KeyValueRow[]) {
            updateDraft({ headers });
          }}
        />
      ) : null}
      {tab === "auth" ? (
        <RequestAuthSection draft={draft} messages={messages} onChange={updateDraft} />
      ) : null}
      {tab === "body" ? (
        <RequestBodySection
          draft={draft}
          isJsonValid={request.body.type === "text" && request.body.isJson}
          messages={messages}
          onChange={updateDraft}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={!hasValidUrl}
          aria-busy={isSending}
          className={cn(iosFilledButtonClassName, "w-full", isSending && "bg-ios-red")}
          onClick={function sendOrCancel() {
            if (isSending) cancel();
            else void send();
          }}
        >
          {isSending ? messages.Cancel : messages.Send}
        </button>
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {
            messages[
              "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device."
            ]
          }{" "}
          {
            messages[
              "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser."
            ]
          }
        </Text>
      </div>
      <div aria-live="polite" className="flex flex-col gap-6">
        {isSending ? (
          <Text className="px-5 text-ios-subheadline text-ios-secondary-label">
            {messages["Sending…"]}
          </Text>
        ) : null}
        {sendState.status === "failed" ? (
          <Text role="alert" className="px-5 text-ios-subheadline text-ios-red">
            {sendState.reason === "aborted"
              ? messages["The request timed out or was canceled."]
              : messages[
                  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached."
                ]}
          </Text>
        ) : null}
        {sendState.status === "done" ? (
          <ResponsePanel locale={locale} messages={messages} response={sendState.response} />
        ) : null}
      </div>
      <RequestCodePanel messages={messages} request={request} />
    </>
  );
}
