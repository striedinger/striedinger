import { getLiveBuses } from "../../../../lib/mta/live-buses";

const busPattern = /^([A-Za-z0-9_-]{1,32})\.json$/u;

interface BusContext {
  readonly params: Promise<{ readonly bus: string }>;
}

export async function GET<RequestType extends Request, ContextType extends BusContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  const busId = busPattern.exec((await params).bus)?.[1];
  if (busId === undefined) return new Response(null, { status: 404 });
  try {
    const buses = Object.values(await getLiveBuses()).flat();
    const bus = buses.find(function isRequestedBus(candidate) {
      return candidate.id === busId;
    });
    return Response.json(bus ? [bus] : [], {
      headers: {
        "Cache-Control": "public, max-age=5, s-maxage=10, stale-while-revalidate=20",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
