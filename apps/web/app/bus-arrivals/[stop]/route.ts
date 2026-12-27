import { getBusStopArrivals } from "../../../lib/mta/bus-arrivals";

const stopPattern = /^(\d{1,8})\.json$/u;

interface StopContext {
  readonly params: Promise<{ readonly stop: string }>;
}

export async function GET<RequestType extends Request, ContextType extends StopContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  const stopId = stopPattern.exec((await params).stop)?.[1];
  if (stopId === undefined) return new Response(null, { status: 404 });
  try {
    const arrivals = await getBusStopArrivals(stopId);
    if (!arrivals) return new Response(null, { status: 404 });
    return Response.json(arrivals, {
      headers: {
        "Cache-Control": "public, max-age=10, s-maxage=15, stale-while-revalidate=30",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
