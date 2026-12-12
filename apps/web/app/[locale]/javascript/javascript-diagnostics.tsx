"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { BrowserDiagnosticsLabels, DiagnosticSection } from "./types";

import { IosBarButton } from "../../../components/ios/ios-bar-button";
import { IosListSection } from "../../../components/ios/ios-list-section";
import { IosToolActions } from "../../../components/ios/ios-tool-actions";
import { IosValueRow, type IosValueStatus } from "../../../components/ios/ios-value-row";
import { consumeResult } from "../../../lib/consume-result";
import { collectBrowserDiagnostics } from "./browser-diagnostics";
import { DiagnosticSectionSkeleton } from "./diagnostic-section-skeleton";

interface JavaScriptDiagnosticsProps {
  readonly labels: BrowserDiagnosticsLabels;
}

export function JavaScriptDiagnostics({ labels }: JavaScriptDiagnosticsProps): React.JSX.Element {
  const [sections, setSections] = useState<ReadonlyArray<DiagnosticSection> | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [completedRefresh, setCompletedRefresh] = useState(0);
  const isRefreshing = refreshCount !== completedRefresh;
  const placeholderSections = [
    { title: labels.documentAndJavaScript, rowCount: 14 },
    { title: labels.screenAndWindow, rowCount: 14 },
    { title: labels.dateTimeAndInternationalization, rowCount: 8 },
    { title: labels.navigator, rowCount: 14 },
    { title: labels.clientHints, rowCount: 6 },
    { title: labels.pluginsAndMimeTypes, rowCount: 3 },
    { title: labels.batteryAndNetwork, rowCount: 5 },
    { title: labels.mediaAndDeviceApis, rowCount: 8 },
    { title: labels.storageApis, rowCount: 6 },
    { title: labels.navigatorProperties, rowCount: 16 },
  ];

  useEffect(
    function collectDetails() {
      let cancelled = false;

      void consumeResult(collectBrowserDiagnostics(labels), function updateSections(nextSections) {
        if (!cancelled) {
          setSections(nextSections);
          setCompletedRefresh(refreshCount);
        }
      });

      return function cancelCollection() {
        cancelled = true;
      };
    },
    [labels, refreshCount],
  );

  function refreshDetails() {
    setRefreshCount(function increment(count) {
      return count + 1;
    });
  }

  function getStatus(value: string): IosValueStatus | undefined {
    if (value === labels.supported || value === labels.enabled) {
      return "positive";
    }

    return value === labels.notSupported ? "negative" : undefined;
  }

  return (
    <div className="flex flex-col gap-6">
      <IosToolActions>
        <IosBarButton
          aria-label={labels.refresh}
          className="text-ios-tint"
          onClick={refreshDetails}
          disabled={!sections || isRefreshing}
        >
          <RefreshIcon />
        </IosBarButton>
      </IosToolActions>

      <div className="flex flex-col gap-6" aria-live="polite" aria-busy={!sections || isRefreshing}>
        {sections ? (
          sections.map(function renderSection(section, sectionIndex) {
            return (
              <IosListSection
                key={section.title}
                className="px-0 [contain-intrinsic-size:auto_20rem] [content-visibility:auto]"
                header={section.title}
                footer={sectionIndex === 0 ? labels.privacy : undefined}
                label={section.title}
              >
                {section.rows.map(function renderRow(diagnosticRow) {
                  const status = getStatus(diagnosticRow.value);

                  return (
                    <IosValueRow
                      key={diagnosticRow.label}
                      label={diagnosticRow.label}
                      value={diagnosticRow.value}
                      status={status}
                      monospaceLabel={!diagnosticRow.label.includes(" ")}
                      monospaceValue={!status}
                    />
                  );
                })}
              </IosListSection>
            );
          })
        ) : (
          <>
            <Text className="sr-only">{labels.collecting}</Text>
            {placeholderSections.map(function renderPlaceholder(placeholder: {
              readonly title: string;
              readonly rowCount: number;
            }) {
              return (
                <DiagnosticSectionSkeleton
                  key={placeholder.title}
                  title={placeholder.title}
                  rowCount={placeholder.rowCount}
                />
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
