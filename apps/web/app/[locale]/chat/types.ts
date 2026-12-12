export interface ChatMessage {
  author: string;
  id: string;
  relayed?: true;
  sentAt: number;
  text: string;
}

export interface VisibleChatMessage {
  author: string;
  id: string;
  isOwn: boolean;
  relayedBy?: string;
  senderId: string;
  sentAt: number;
  text: string;
}

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  type: "encrypted";
}

export interface PairingBundle {
  alias?: string;
  description: RTCSessionDescriptionInit;
  key?: string;
  version: 1;
}

export interface PeerIdentity {
  alias: string;
  id: string;
}

export interface PeerSession extends PeerIdentity {
  channel: RTCDataChannel;
  connection: RTCPeerConnection;
  key: CryptoKey;
}

export type PairingState = "idle" | "creating" | "share" | "answer" | "connecting";

export interface ChatLabels {
  anonymousAlias: string;
  back: string;
  cancelPairing: string;
  closeDevices: string;
  connect: string;
  connecting: string;
  connectionFailed: string;
  connectToChat: string;
  connectToJoin: string;
  continue: string;
  copied: string;
  devicesConnected: string;
  downloadingTranslation: string;
  invalidAnswer: string;
  invalidInvite: string;
  inviteFailed: string;
  inviteSomeone: string;
  joinWithInvite: string;
  keepPageOpen: string;
  localOnly: string;
  message: string;
  messageNearby: string;
  messages: string;
  nearbyDevices: string;
  noMessages: string;
  oneDeviceConnected: string;
  pairingCode: string;
  pasteInvite: string;
  pasteReply: string;
  preparingConnection: string;
  privacyIntro: string;
  readyToConnect: string;
  relayedVia: string;
  send: string;
  sendInvite: string;
  sendInviteInstruction: string;
  sendReply: string;
  sendReplyInstruction: string;
  shared: string;
  showCode: string;
  title: string;
  translatedFrom: string;
  translateFrom: string;
  translating: string;
  you: string;
  youAre: string;
}
