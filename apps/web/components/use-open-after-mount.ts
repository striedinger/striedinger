"use client";

import { useEffect, useState } from "react";

export function useOpenAfterMount(open: boolean) {
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(function markMountedAfterFirstFrame() {
    const frame = requestAnimationFrame(function markMounted() {
      setHasMounted(true);
    });
    return function cancelMountedMark() {
      cancelAnimationFrame(frame);
    };
  }, []);

  return hasMounted && open;
}
