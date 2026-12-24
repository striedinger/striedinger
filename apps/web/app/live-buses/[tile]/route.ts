import { getLiveBuses } from "../../../lib/mta/live-buses";

const tilePattern = /^(\d{1,4}-\d{1,4})\.json$/u;

interface TileContext {
  readonly params: Promise<{ readonly tile: string }>;
}

export async function GET<RequestType extends Request, ContextType extends TileContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  const tile = tilePattern.exec((await params).tile)?.[1];
  if (tile === undefined) return new Response(null, { status: 404 });
  try {
    const buses = await getLiveBuses();
    return Response.json(buses[tile] ?? [], {
      headers: {
        "Cache-Control": "public, max-age=5, s-maxage=10, stale-while-revalidate=20",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
