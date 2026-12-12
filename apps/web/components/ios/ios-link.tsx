"use client";
import type * as React from "react";
import type { ComponentPropsWithRef, MouseEvent } from "react";

import Link from "next/link";

import type { ReadonlyValue } from "../../lib/values";
import type { IosNavigationDirection } from "./ios-navigation-transition";

import { useIosRouter } from "./ios-navigation-context";

type IosLinkProps = Omit<ComponentPropsWithRef<typeof Link>, "href" | "replace" | "scroll"> & {
  readonly direction?: IosNavigationDirection | "none";
  readonly href: string;
};

function isModifiedClick<EventType extends MouseEvent<HTMLAnchorElement>>(
  event: Readonly<EventType>,
) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function IosLink<InputProps extends IosLinkProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { children, direction = "forward", href, onClick, ...props }: IosLinkProps = input;
  const iosRouter = useIosRouter();

  return (
    <Link
      {...props}
      href={href}
      scroll={false}
      onClick={function pushScreen<EventType extends MouseEvent<HTMLAnchorElement>>(
        event: Readonly<EventType>,
      ) {
        onClick?.(event);
        if (event.defaultPrevented || isModifiedClick(event)) return;
        event.preventDefault();
        iosRouter.push(href, { direction });
      }}
    >
      {children}
    </Link>
  );
}
