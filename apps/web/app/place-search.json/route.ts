import type { NextRequest } from "next/server";

import { searchLocations } from "../../lib/mta/search-locations";

export async function GET<RequestType extends NextRequest>(
  request: Readonly<RequestType>,
): Promise<Response> {
  const query = request.nextUrl.searchParams.get("query") ?? "";
  try {
    return Response.json(await searchLocations(query, "autocomplete"), {
      headers: { "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
