import type * as React from "react";

import { occurrenceKey } from "../../../../lib/values";
import { TrainIcon } from "../train-icon";
import { subwayRoutes } from "./subway-map-data";

interface AlertTextProps {
  readonly text: string;
}

const routeNames = new Set<string>(subwayRoutes);

function readRoute(token: string): string | null {
  const name = token === "SIR" ? "SI" : token;
  return routeNames.has(name) ? name : null;
}

export function AlertText({ text }: AlertTextProps): React.JSX.Element {
  const nextKey = occurrenceKey();
  return (
    <>
      {text.split(/\[([^\]]+)\]/u).map(function renderPart(part, index) {
        const key = nextKey(part);
        if (index % 2 === 0) return part;
        const route = readRoute(part);
        return route === null ? (
          part.replace(/ icon$/u, "")
        ) : (
          <span key={key} className="mx-0.5 inline-flex align-[-0.2em] [&_svg]:size-[1.25em]">
            <TrainIcon route={route} size="small" />
            <span className="sr-only">{route}</span>
          </span>
        );
      })}
    </>
  );
}
