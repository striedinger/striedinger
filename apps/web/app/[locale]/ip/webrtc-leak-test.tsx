"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { WebRtcLabels } from "./types";

import { IosListSection } from "../../../components/ios/ios-list-section";
import { hasText } from "../../../lib/values";

interface IceCandidateResult {
  readonly address: string;
  readonly protocol: string;
  readonly type: string;
}

interface WebRtcLeakTestProps {
  readonly labels: WebRtcLabels;
}

type TestState =
  | { readonly status: "idle" }
  | { readonly status: "testing" }
  | { readonly status: "success"; readonly candidates: ReadonlyArray<IceCandidateResult> }
  | { readonly status: "error"; readonly message: string };

export function WebRtcLeakTest({ labels }: WebRtcLeakTestProps): React.JSX.Element {
  const [state, setState] = useState<TestState>({ status: "idle" });

  async function runTest() {
    if (state.status === "testing") {
      return;
    }

    if (!("RTCPeerConnection" in window)) {
      setState({ status: "error", message: labels.notSupported });
      return;
    }

    setState({ status: "testing" });

    try {
      const candidates = await collectIceCandidates();
      setState({ status: "success", candidates });
    } catch {
      setState({ status: "error", message: labels.failed });
    }
  }

  const isTesting = state.status === "testing";

  return (
    <div className="flex flex-col gap-6">
      <IosListSection
        className="px-0"
        header={labels.heading}
        footer={labels.description}
        label={labels.heading}
      >
        <li>
          <button
            type="button"
            aria-disabled={isTesting}
            aria-busy={isTesting}
            className="flex min-h-11 w-full items-center px-4 text-left text-ios-body text-ios-tint transition-colors duration-150 outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed aria-disabled:text-ios-secondary-label motion-reduce:transition-none"
            onClick={function startTest() {
              void runTest();
            }}
          >
            {isTesting ? labels.testing : labels.runTest}
          </button>
        </li>
      </IosListSection>

      <div aria-live="polite">
        {state.status === "success" ? (
          <IosListSection className="px-0" header={labels.candidates} label={labels.candidates}>
            {state.candidates.length === 0 ? (
              <li className="flex min-h-11 items-center gap-2.5 px-4 py-2.75">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ios-green" />
                <Text className="text-ios-body text-ios-label">{labels.noCandidates}</Text>
              </li>
            ) : null}
            {state.candidates.map(function renderCandidate(candidate) {
              return (
                <li
                  key={`${candidate.type}-${candidate.address}-${candidate.protocol}`}
                  className="relative flex min-h-11 items-center justify-between gap-4 px-4 py-2.75 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <Text
                    as="span"
                    family="mono"
                    className="min-w-0 text-ios-subheadline leading-[22px] break-all text-ios-label"
                  >
                    <span className="sr-only">{labels.address} </span>
                    {candidate.address}
                  </Text>
                  <Text
                    as="span"
                    className="shrink-0 text-right text-ios-subheadline text-ios-secondary-label"
                  >
                    <span className="sr-only">{labels.candidateType} </span>
                    {candidate.type}
                    <span aria-hidden="true"> · </span>
                    <span className="sr-only">{labels.protocol} </span>
                    {candidate.protocol.toUpperCase()}
                  </Text>
                </li>
              );
            })}
          </IosListSection>
        ) : null}

        {state.status === "error" ? (
          <IosListSection className="px-0" label={labels.heading}>
            <li className="flex min-h-11 items-center gap-2.5 px-4 py-2.75">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ios-red" />
              <Text className="text-ios-body text-ios-label">{state.message}</Text>
            </li>
          </IosListSection>
        ) : null}
      </div>
    </div>
  );
}

async function collectIceCandidates(): Promise<ReadonlyArray<IceCandidateResult>> {
  const connection = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
  });
  const candidates = new Map<string, IceCandidateResult>();

  try {
    connection.createDataChannel("ip-diagnostic");

    const completed = new Promise<void>(function waitForCandidates(resolve) {
      const timeout = window.setTimeout(resolve, 5_000);

      connection.addEventListener("icecandidate", function handleCandidate<
        EventType extends RTCPeerConnectionIceEvent,
      >(event: Readonly<EventType>) {
        if (!event.candidate) {
          window.clearTimeout(timeout);
          resolve();
          return;
        }

        const parsedCandidate = parseIceCandidate(event.candidate);
        if (parsedCandidate) {
          candidates.set(
            `${parsedCandidate.type}-${parsedCandidate.address}-${parsedCandidate.protocol}`,
            parsedCandidate,
          );
        }
      });
    });
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    await completed;

    return Array.from(candidates.values());
  } finally {
    connection.close();
  }
}

function parseIceCandidate(candidate: RTCIceCandidate): IceCandidateResult | null {
  const parts = candidate.candidate.split(" ");
  const address = parts[4];
  const protocol = parts[2];
  const typeIndex = parts.indexOf("typ");
  const type = typeIndex >= 0 ? parts[typeIndex + 1] : undefined;

  if (!hasText(address) || !hasText(protocol) || !hasText(type)) {
    return null;
  }

  return { address, protocol, type };
}
