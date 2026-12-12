"use client";

import type { ComponentPropsWithRef } from "react";

import Link from "next/link";
import { useState } from "react";

type IosIntentPrefetchLinkProps = Omit<ComponentPropsWithRef<typeof Link>, "prefetch">;

export function IosIntentPrefetchLink({
  children,
  onFocus,
  onPointerEnter,
  onTouchStart,
  ...props
}: IosIntentPrefetchLinkProps) {
  const [hasIntent, setHasIntent] = useState(false);

  return (
    <Link
      {...props}
      prefetch={hasIntent ? null : false}
      onFocus={function prefetchOnFocus(event) {
        setHasIntent(true);
        onFocus?.(event);
      }}
      onPointerEnter={function prefetchOnHover(event) {
        setHasIntent(true);
        onPointerEnter?.(event);
      }}
      onTouchStart={function prefetchOnTouch(event) {
        setHasIntent(true);
        onTouchStart?.(event);
      }}
    >
      {children}
    </Link>
  );
}
