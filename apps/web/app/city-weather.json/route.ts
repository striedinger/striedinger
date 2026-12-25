import { connection } from "next/server";

import { getCityWeather } from "../../lib/mta/live-weather";

export async function GET(): Promise<Response> {
  await connection();
  try {
    return Response.json(await getCityWeather(), {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
