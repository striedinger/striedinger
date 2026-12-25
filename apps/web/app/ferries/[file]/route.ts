import { getFerryRoutes, getLiveFerries } from "../../../lib/mta/live-ferries";

interface FileContext {
  readonly params: Promise<{ readonly file: string }>;
}

const files = {
  "live.json": {
    load: getLiveFerries,
    cacheControl: "public, max-age=5, s-maxage=8, stale-while-revalidate=20",
  },
  "routes.json": {
    load: getFerryRoutes,
    cacheControl: "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400",
  },
} as const;

export async function GET<RequestType extends Request, ContextType extends FileContext>(
  _request: Readonly<RequestType>,
  { params }: Readonly<ContextType>,
): Promise<Response> {
  const { file } = await params;
  if (file !== "live.json" && file !== "routes.json") return new Response(null, { status: 404 });
  const { load, cacheControl } = files[file];
  try {
    return Response.json(await load(), {
      headers: { "Cache-Control": cacheControl, "X-Robots-Tag": "noindex" },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
