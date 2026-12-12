"use client";
import type * as React from "react";
import type { ComponentPropsWithRef } from "react";

import Link from "next/link";
import { useState } from "react";

import type { ReadonlyValue } from "../../lib/values";

type IosIntentPrefetchLinkProps = Omit<ComponentPropsWithRef<typeof Link>, "prefetch">;

export function IosIntentPrefetchLink<InputProps extends IosIntentPrefetchLinkProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { children, onFocus, onPointerEnter, onTouchStart, ...props }: IosIntentPrefetchLinkProps =
    input;
  const [hasIntent, setHasIntent] = useState(false);

  return (
    <Link
      {...props}
      prefetch={hasIntent ? null : false}
      onFocus={function prefetchOnFocus<EventType extends React.FocusEvent<HTMLAnchorElement>>(
        event: Readonly<EventType>,
      ) {
        setHasIntent(true);
        onFocus?.(event);
      }}
      onPointerEnter={function prefetchOnHover<
        EventType extends React.PointerEvent<HTMLAnchorElement>,
      >(event: Readonly<EventType>) {
        setHasIntent(true);
        onPointerEnter?.(event);
      }}
      onTouchStart={function prefetchOnTouch<EventType extends React.TouchEvent<HTMLAnchorElement>>(
        event: Readonly<EventType>,
      ) {
        setHasIntent(true);
        onTouchStart?.(event);
      }}
    >
      {children}
    </Link>
  );
}
