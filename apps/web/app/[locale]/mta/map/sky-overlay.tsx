import type * as React from "react";

import { useEffect, useState } from "react";

import type { MapSky } from "./map-sky";
import type { Precipitation } from "./types";

import { animatePrecipitation } from "./weather-canvas";

interface SkyOverlayProps {
  readonly sky: MapSky;
  readonly precipitation: Precipitation | null;
  readonly eastwardWind: number;
}

export function SkyOverlay<Props extends SkyOverlayProps>({
  sky,
  precipitation,
  eastwardWind,
}: Readonly<Props>): React.JSX.Element {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const kind = precipitation?.kind;
  const intensity = precipitation?.intensity ?? 0;
  const isDark = sky.scheme === "dark";

  useEffect(
    function showPrecipitation(): (() => void) | undefined {
      if (!canvas || !kind) return undefined;
      return animatePrecipitation(canvas, { kind, intensity }, eastwardWind, isDark);
    },
    [canvas, kind, intensity, eastwardWind, isDark],
  );

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {sky.veils.map(function renderVeil(veil) {
        return (
          <div
            key={veil.color}
            className="absolute inset-0"
            style={{ backgroundColor: veil.color, opacity: veil.opacity }}
          />
        );
      })}
      {sky.fogOpacity > 0.01 ? (
        <div
          className="absolute inset-0 bg-linear-to-b from-white via-white/45 to-white/25"
          style={{ opacity: sky.fogOpacity }}
        />
      ) : null}
      {kind ? (
        <canvas ref={setCanvas} className="absolute inset-0 size-full motion-reduce:hidden" />
      ) : null}
    </div>
  );
}
