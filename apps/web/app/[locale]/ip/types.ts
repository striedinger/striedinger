export interface IpDiagnosticRow {
  readonly label: string;
  readonly value: string;
}

export interface RequestDiagnostics {
  readonly headers: ReadonlyArray<IpDiagnosticRow>;
  readonly ipAddress: string;
  readonly ipVersion: string;
  readonly location: ReadonlyArray<IpDiagnosticRow>;
  readonly request: ReadonlyArray<IpDiagnosticRow>;
}

export interface WebRtcLabels {
  readonly address: string;
  readonly candidates: string;
  readonly candidateType: string;
  readonly description: string;
  readonly failed: string;
  readonly heading: string;
  readonly noCandidates: string;
  readonly notSupported: string;
  readonly protocol: string;
  readonly runTest: string;
  readonly testing: string;
}
