export interface DiagnosticRow {
  readonly label: string;
  readonly value: string;
}

export interface DiagnosticSection {
  readonly rows: ReadonlyArray<DiagnosticRow>;
  readonly title: string;
}

export interface BrowserDiagnosticsLabels {
  readonly batteryAndNetwork: string;
  readonly clientHints: string;
  readonly collecting: string;
  readonly dateTimeAndInternationalization: string;
  readonly documentAndJavaScript: string;
  readonly enabled: string;
  readonly mediaAndDeviceApis: string;
  readonly navigator: string;
  readonly navigatorProperties: string;
  readonly notSupported: string;
  readonly pluginsAndMimeTypes: string;
  readonly privacy: string;
  readonly refresh: string;
  readonly screenAndWindow: string;
  readonly storageApis: string;
  readonly supported: string;
  readonly unavailable: string;
}
