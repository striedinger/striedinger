interface ListeningTrack {
  readonly title: string;
  readonly subtitle: string;
  readonly album: string;
  readonly artworkUrl: string;
  readonly spotifyUrl: string;
  readonly durationMs: number;
}

export type ListeningState =
  | {
      readonly status: "playing" | "paused";
      readonly track: ListeningTrack;
      readonly progressMs: number;
      readonly observedAt: number;
    }
  | {
      readonly status: "idle";
      readonly track: ListeningTrack | null;
      readonly playedAt: string | null;
    }
  | { readonly status: "unavailable" };

interface SpotifyImage {
  readonly url?: unknown;
  readonly width?: unknown;
}

interface SpotifyItem {
  readonly type?: unknown;
  readonly name?: unknown;
  readonly duration_ms?: unknown;
  readonly external_urls?: { readonly spotify?: unknown };
  readonly artists?: Array<{ readonly name?: unknown }>;
  readonly album?: { readonly name?: unknown; readonly images?: readonly SpotifyImage[] };
  readonly show?: { readonly name?: unknown; readonly images?: readonly SpotifyImage[] };
  readonly images?: SpotifyImage[];
}

const artworkHost = "i.scdn.co";
const spotifyHost = "open.spotify.com";
const preferredArtworkWidth = 300;

export function parseCurrentlyPlaying(payload: unknown, observedAt: number): ListeningState | null {
  if (!isRecord(payload)) return null;
  const track = parseItem(payload["item"]);
  if (!track) return null;
  const progressMs = clamp(readNumber(payload["progress_ms"]), 0, track.durationMs);
  return {
    status: payload["is_playing"] === true ? "playing" : "paused",
    track,
    progressMs,
    observedAt,
  };
}

export function parseRecentlyPlayed(payload: unknown): ListeningState {
  const items: unknown[] =
    isRecord(payload) && Array.isArray(payload["items"]) ? payload["items"] : [];
  const [latest] = items;
  if (!isRecord(latest)) return { status: "idle", track: null, playedAt: null };
  const playedAt =
    typeof latest["played_at"] === "string" && !Number.isNaN(Date.parse(latest["played_at"]))
      ? latest["played_at"]
      : null;
  return { status: "idle", track: parseItem(latest["track"]), playedAt };
}

function parseItem(value: unknown): ListeningTrack | null {
  if (!isRecord(value)) return null;
  const item = value as SpotifyItem;
  const title = readText(item.name);
  if (!title) return null;
  const isEpisode = item.type === "episode";
  const subtitle = isEpisode
    ? readText(item.show?.name)
    : (item.artists ?? [])
        .map(function readArtistName(artist) {
          return readText(artist.name);
        })
        .filter(Boolean)
        .join(", ");
  return {
    title,
    subtitle,
    album: isEpisode ? "" : readText(item.album?.name),
    ...pickArtwork(isEpisode ? pickEpisodeImages(item) : item.album?.images),
    spotifyUrl: readHttpsUrl(item.external_urls?.spotify, spotifyHost),
    durationMs: Math.max(0, readNumber(item.duration_ms)),
  };
}

function pickArtwork(images: readonly SpotifyImage[] | undefined) {
  const candidates = readArtwork(images);
  const preferred =
    candidates.find(function isLargeEnough(image: {
      readonly url: string;
      readonly width: number;
    }) {
      return image.width >= preferredArtworkWidth;
    }) ?? candidates.at(-1);
  return { artworkUrl: preferred?.url ?? "" };
}

function pickEpisodeImages<ItemType extends SpotifyItem>(item: Readonly<ItemType>) {
  return readArtwork(item.images).length > 0 ? item.images : item.show?.images;
}

function readArtwork(images: readonly SpotifyImage[] | undefined) {
  return (images ?? [])
    .map(function readImage(image) {
      return { url: readHttpsUrl(image.url, artworkHost), width: readNumber(image.width) };
    })
    .filter(function hasUrl(image: { readonly url: string; readonly width: number }) {
      return image.url;
    })
    .toSorted(function byWidth(
      first: { readonly url: string; readonly width: number },
      second: { readonly url: string; readonly width: number },
    ) {
      return first.width - second.width;
    });
}

function readHttpsUrl(value: unknown, hostname: string) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === hostname ? url.toString() : "";
  } catch {
    return "";
  }
}

function readText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
