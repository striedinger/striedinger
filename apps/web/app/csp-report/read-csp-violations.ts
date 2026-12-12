import { isRecord } from "../../lib/values";
export interface CspViolation {
  readonly blocked: string;
  readonly directive: string;
  readonly disposition: string;
  readonly document: string;
  readonly line: number | null;
  readonly sample: string;
  readonly source: string;
}

const maximumViolationsPerRequest = 20;

export function readCspViolations(contentType: string, body: unknown): CspViolation[] {
  if (contentType.startsWith("application/csp-report")) {
    const report = readRecord(readRecord(body)?.["csp-report"]);
    return report ? [readLegacyReport(report)] : [];
  }
  if (!Array.isArray(body)) return [];

  return body.slice(0, maximumViolationsPerRequest).flatMap(function readReportingApiEntry(entry) {
    const report = readRecord(entry);
    const reportBody = readRecord(report?.["body"]);
    if (report?.["type"] !== "csp-violation" || !reportBody) return [];
    return [
      {
        blocked: describeLocation(reportBody["blockedURL"]),
        directive: readText(reportBody["effectiveDirective"], 60),
        disposition: readText(reportBody["disposition"], 20),
        document: describeLocation(reportBody["documentURL"]),
        line: readLine(reportBody["lineNumber"]),
        sample: readText(reportBody["sample"], 80),
        source: describeLocation(reportBody["sourceFile"]),
      },
    ];
  });
}

function readLegacyReport(report: Readonly<Record<string, unknown>>): CspViolation {
  return {
    blocked: describeLocation(report["blocked-uri"]),
    directive: readText(report["effective-directive"] ?? report["violated-directive"], 60),
    disposition: readText(report["disposition"], 20),
    document: describeLocation(report["document-uri"]),
    line: readLine(report["line-number"]),
    sample: readText(report["script-sample"], 80),
    source: describeLocation(report["source-file"]),
  };
}

function describeLocation(value: unknown): string {
  const text = readText(value, 2_048);
  try {
    const url = new URL(text);
    return `${url.origin}${url.pathname}`.slice(0, 200);
  } catch {
    return text.slice(0, 40);
  }
}

function readText(value: unknown, maximumLength: number): string {
  return typeof value === "string" ? value.slice(0, maximumLength) : "";
}

function readLine(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}
