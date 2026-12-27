import type { BusStop } from "../../[locale]/mta/map/types";

import { listBusStops } from "../../../lib/mta/bus-network";
import { getBusTile } from "../../../lib/mta/bus-tiles";

const tilePattern = /^(\d{1,4}-\d{1,4})\.json$/u;

const stopsByTile = new Map<string, BusStop[]>();
for (const stop of listBusStops()) {
  const tile = getBusTile(stop.longitude, stop.latitude);
  const stops = stopsByTile.get(tile) ?? [];
  stops.push(stop);
  stopsByTile.set(tile, stops);
}

interface TileContext {
  readonly params: Promise<{ readonly tile: string }>;
}

export async function GET<RequestType extends Request, ContextType extends TileContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  const tile = tilePattern.exec((await params).tile)?.[1];
  if (tile === undefined) return new Response(null, { status: 404 });
  return Response.json(stopsByTile.get(tile) ?? [], {
    headers: {
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      "X-Robots-Tag": "noindex",
    },
  });
}
