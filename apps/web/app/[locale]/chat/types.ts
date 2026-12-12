export interface ChatMessage {
  readonly author: string;
  readonly id: string;
  readonly relayed?: true;
  readonly sentAt: number;
  readonly text: string;
}

export interface VisibleChatMessage {
  readonly author: string;
  readonly id: string;
  readonly isOwn: boolean;
  readonly relayedBy?: string;
  readonly senderId: string;
  readonly sentAt: number;
  readonly text: string;
}

export interface EncryptedEnvelope {
  readonly ciphertext: string;
  readonly iv: string;
  readonly type: "encrypted";
}

export interface PairingBundle {
  readonly alias?: string;
  readonly description: RTCSessionDescriptionInit;
  readonly key?: string;
  readonly version: 1;
}

export interface PeerIdentity {
  readonly alias: string;
  readonly id: string;
}

export interface PeerSession extends PeerIdentity {
  readonly channel: RTCDataChannel;
  readonly connection: RTCPeerConnection;
  readonly key: CryptoKey;
}

export type PairingState = "idle" | "creating" | "share" | "answer" | "connecting";

export interface ChatLabels {
  readonly anonymousAlias: string;
  readonly back: string;
  readonly cancelPairing: string;
  readonly closeDevices: string;
  readonly connect: string;
  readonly connecting: string;
  readonly connectionFailed: string;
  readonly connectToChat: string;
  readonly connectToJoin: string;
  readonly continue: string;
  readonly copied: string;
  readonly devicesConnected: string;
  readonly downloadingTranslation: string;
  readonly invalidAnswer: string;
  readonly invalidInvite: string;
  readonly inviteFailed: string;
  readonly inviteSomeone: string;
  readonly joinWithInvite: string;
  readonly keepPageOpen: string;
  readonly localOnly: string;
  readonly message: string;
  readonly messageNearby: string;
  readonly messages: string;
  readonly nearbyDevices: string;
  readonly noMessages: string;
  readonly oneDeviceConnected: string;
  readonly pairingCode: string;
  readonly pasteInvite: string;
  readonly pasteReply: string;
  readonly preparingConnection: string;
  readonly privacyIntro: string;
  readonly readyToConnect: string;
  readonly relayedVia: string;
  readonly send: string;
  readonly sendInvite: string;
  readonly sendInviteInstruction: string;
  readonly sendReply: string;
  readonly sendReplyInstruction: string;
  readonly shared: string;
  readonly showCode: string;
  readonly title: string;
  readonly translatedFrom: string;
  readonly translateFrom: string;
  readonly translating: string;
  readonly you: string;
  readonly youAre: string;
}
