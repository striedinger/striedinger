import type { ReactNode } from "react";

export interface IosMenuAction {
  readonly checked?: boolean;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly icon?: ReactNode;
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
}

export interface IosMenuSection {
  readonly actions: readonly IosMenuAction[];
  readonly id: string;
  readonly title?: string;
}

export interface IosMenuVirtualAnchor {
  readonly getBoundingClientRect: () => DOMRect;
}
