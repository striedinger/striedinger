export interface DropLabels {
  readonly addFiles: string;
  readonly availableFiles: string;
  readonly copied: string;
  readonly copyFailed: string;
  readonly copyLink: string;
  readonly description: string;
  readonly directConnection: string;
  readonly download: string;
  readonly dropFiles: string;
  readonly dropHint: string;
  readonly encrypted: string;
  readonly fileReady: string;
  readonly fileInvalid: string;
  readonly fileTooLarge: string;
  readonly filesReady: string;
  readonly join: string;
  readonly joinCode: string;
  readonly joinHint: string;
  readonly invalidCode: string;
  readonly latePeerHint: string;
  readonly latePeerJoined: string;
  readonly noFiles: string;
  readonly noPeers: string;
  readonly notNow: string;
  readonly onePeer: string;
  readonly peers: string;
  readonly preparing: string;
  readonly privacy: string;
  readonly roomCode: string;
  readonly roomError: string;
  readonly retry: string;
  readonly selectFiles: string;
  readonly sendFiles: string;
  readonly sending: string;
  readonly sendOneFile: string;
  readonly sessionLimit: string;
  readonly share: string;
  readonly shareHint: string;
  readonly title: string;
  readonly transferFailed: string;
  readonly waiting: string;
}

export interface SharedFile {
  readonly file: File;
  readonly id: string;
}

type TransferDirection = "incoming" | "outgoing";
type TransferStatus = "complete" | "error" | "sending" | "waiting";
type TransferErrorReason = "file-too-large" | "invalid-payload" | "send-failed" | "session-limit";

export interface TransferItem {
  readonly direction: TransferDirection;
  readonly errorReason?: TransferErrorReason | undefined;
  readonly id: string;
  readonly name: string;
  readonly progress: number;
  readonly size: number;
  readonly blob?: Blob | undefined;
  readonly status: TransferStatus;
}

export interface TransferMetadata {
  readonly id: string;
  readonly lastModified: number;
  readonly name: string;
  readonly size: number;
}
