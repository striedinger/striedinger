import type * as React from "react";

import { ViewTransition, type ReactNode } from "react";

const screenTransitionClasses = {
  "ios-nav-forward": "ios-nav-forward",
  "ios-nav-back": "ios-nav-back",
  default: "none",
};

interface IosScreenTransitionProps {
  readonly children: ReactNode;
}

export function IosScreenTransition<Props extends IosScreenTransitionProps>({
  children,
}: Readonly<Props>): React.JSX.Element {
  return (
    <ViewTransition
      default="none"
      enter={screenTransitionClasses}
      exit={screenTransitionClasses}
      update={screenTransitionClasses}
    >
      {children}
    </ViewTransition>
  );
}
