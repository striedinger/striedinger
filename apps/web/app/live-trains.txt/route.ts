import { connection } from "next/server";

import { getLiveTrains } from "../../lib/mta/live-trains";
import { encodeSnapshot } from "../../lib/mta/snapshot-text";

export async function GET(): Promise<Response> {
  await connection();
  try {
    return new Response(encodeSnapshot(await getLiveTrains()), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=5, s-maxage=10, stale-while-revalidate=20",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
