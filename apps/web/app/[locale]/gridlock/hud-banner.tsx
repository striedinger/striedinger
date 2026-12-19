"use client";
import type * as React from "react";

import { useEffect, useState } from "react";

interface HudBannerProps {
  readonly messageId: number;
  readonly text: string | null;
}

const visibleMilliseconds = 1400;

export function HudBanner({ messageId, text }: HudBannerProps): React.JSX.Element | null {
  const [hiddenId, setHiddenId] = useState(0);

  useEffect(
    function hideAfterDelay() {
      const timeout = window.setTimeout(function hideBanner() {
        setHiddenId(messageId);
      }, visibleMilliseconds);
      return function cancelHide() {
        window.clearTimeout(timeout);
      };
    },
    [messageId],
  );

  if (text === null || hiddenId === messageId || messageId === 0) return null;
  return (
    <output
      key={messageId}
      className="block animate-in text-center text-5xl font-black tracking-tight text-white italic drop-shadow-lg duration-300 zoom-in-50 [-webkit-text-stroke:2px_var(--ios-tint)] fade-in sm:text-7xl"
    >
      {text}
    </output>
  );
}
