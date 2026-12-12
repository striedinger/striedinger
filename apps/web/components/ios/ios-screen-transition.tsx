import { ViewTransition, type ReactNode } from "react";

const screenTransitionClasses = {
  "ios-nav-forward": "ios-nav-forward",
  "ios-nav-back": "ios-nav-back",
  default: "none",
};

interface IosScreenTransitionProps {
  children: ReactNode;
}

export function IosScreenTransition({ children }: IosScreenTransitionProps) {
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
