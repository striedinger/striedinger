import { connection } from "next/server";

import { getBusStatus, getSubwayStatus } from "../../../lib/mta/service-status";

interface ModeContext {
  readonly params: Promise<{ readonly mode: string }>;
}

const loaders = new Map([
  ["subway.json", getSubwayStatus],
  ["buses.json", getBusStatus],
]);

export async function GET<RequestType extends Request, ContextType extends ModeContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  await connection();
  const load = loaders.get((await params).mode);
  if (!load) return new Response(null, { status: 404 });
  try {
    return Response.json(await load(), {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
