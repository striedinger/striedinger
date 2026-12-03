export interface DropLabels {
  addFiles: string;
  availableFiles: string;
  copied: string;
  copyFailed: string;
  copyLink: string;
  description: string;
  directConnection: string;
  download: string;
  dropFiles: string;
  dropHint: string;
  encrypted: string;
  fileReady: string;
  fileInvalid: string;
  fileTooLarge: string;
  filesReady: string;
  join: string;
  joinCode: string;
  joinHint: string;
  invalidCode: string;
  latePeerHint: string;
  latePeerJoined: string;
  noFiles: string;
  noPeers: string;
  notNow: string;
  onePeer: string;
  peers: string;
  preparing: string;
  privacy: string;
  roomCode: string;
  roomError: string;
  retry: string;
  selectFiles: string;
  sendFiles: string;
  sending: string;
  sendOneFile: string;
  sessionLimit: string;
  share: string;
  shareHint: string;
  title: string;
  transferFailed: string;
  waiting: string;
}

export interface SharedFile {
  file: File;
  id: string;
}

type TransferDirection = "incoming" | "outgoing";
type TransferStatus = "complete" | "error" | "sending" | "waiting";
type TransferErrorReason = "file-too-large" | "invalid-payload" | "send-failed" | "session-limit";

export interface TransferItem {
  direction: TransferDirection;
  errorReason?: TransferErrorReason | undefined;
  id: string;
  name: string;
  progress: number;
  size: number;
  /** A received file's contents, once it has fully arrived. */
  blob?: Blob | undefined;
  status: TransferStatus;
}

export interface TransferMetadata {
  id: string;
  lastModified: number;
  name: string;
  size: number;
}
