export const headerCategories = ["request", "response", "caching", "security", "cors"] as const;

export type HeaderCategory = (typeof headerCategories)[number];

interface HttpHeader {
  readonly category: HeaderCategory;
  readonly description: string;
  readonly example: string;
  readonly name: string;
}

export const httpHeaders = [
  {
    name: "Accept",
    category: "request",
    description: "Media types the client can handle, in order of preference.",
    example: "Accept: application/json, text/plain;q=0.8",
  },
  {
    name: "Accept-Encoding",
    category: "request",
    description: "Compression formats the client understands.",
    example: "Accept-Encoding: gzip, br, zstd",
  },
  {
    name: "Accept-Language",
    category: "request",
    description: "Languages the user prefers for the response.",
    example: "Accept-Language: en-US, es;q=0.7",
  },
  {
    name: "Authorization",
    category: "request",
    description: "Credentials that authenticate the client, such as a bearer token.",
    example: "Authorization: Bearer eyJhbGciOi…",
  },
  {
    name: "Content-Type",
    category: "request",
    description: "The media type of the body, in requests and responses.",
    example: "Content-Type: application/json; charset=utf-8",
  },
  {
    name: "Content-Length",
    category: "request",
    description: "The size of the body in bytes.",
    example: "Content-Length: 348",
  },
  {
    name: "Cookie",
    category: "request",
    description: "Cookies the browser stored for this site.",
    example: "Cookie: session=abc123; theme=dark",
  },
  {
    name: "Host",
    category: "request",
    description: "The host and port the request is for; required in HTTP/1.1.",
    example: "Host: api.example.com",
  },
  {
    name: "If-None-Match",
    category: "request",
    description: "Makes the request conditional on the ETag having changed.",
    example: 'If-None-Match: "33a64df5"',
  },
  {
    name: "If-Modified-Since",
    category: "request",
    description: "Makes the request conditional on the resource changing after a date.",
    example: "If-Modified-Since: Wed, 21 Oct 2026 07:28:00 GMT",
  },
  {
    name: "Origin",
    category: "request",
    description: "The scheme, host, and port that started a cross-origin or POST request.",
    example: "Origin: https://app.example.com",
  },
  {
    name: "Referer",
    category: "request",
    description: "The address of the page that linked to or requested the resource.",
    example: "Referer: https://example.com/pricing",
  },
  {
    name: "User-Agent",
    category: "request",
    description: "Identifies the client software making the request.",
    example: "User-Agent: Mozilla/5.0 (Macintosh; …)",
  },
  {
    name: "Range",
    category: "request",
    description: "Asks for only part of the resource, by byte range.",
    example: "Range: bytes=0-1023",
  },
  {
    name: "Sec-Fetch-Site",
    category: "request",
    description: "Tells the server whether the request came from the same site or another one.",
    example: "Sec-Fetch-Site: cross-site",
  },
  {
    name: "X-Forwarded-For",
    category: "request",
    description: "The client IP addresses a request passed through proxies for.",
    example: "X-Forwarded-For: 203.0.113.7, 198.51.100.2",
  },
  {
    name: "Content-Encoding",
    category: "response",
    description: "The compression applied to the body.",
    example: "Content-Encoding: br",
  },
  {
    name: "Content-Disposition",
    category: "response",
    description: "Whether to show the body inline or download it, and its file name.",
    example: 'Content-Disposition: attachment; filename="report.pdf"',
  },
  {
    name: "Location",
    category: "response",
    description: "Where to go next after a redirect or a 201 Created.",
    example: "Location: /items/42",
  },
  {
    name: "Set-Cookie",
    category: "response",
    description: "Stores a cookie in the browser, with its scope and lifetime.",
    example: "Set-Cookie: id=a3fW; Secure; HttpOnly; SameSite=Lax",
  },
  {
    name: "Retry-After",
    category: "response",
    description: "How long to wait before trying again, in seconds or as a date.",
    example: "Retry-After: 120",
  },
  {
    name: "WWW-Authenticate",
    category: "response",
    description: "How to authenticate, sent with 401 responses.",
    example: 'WWW-Authenticate: Bearer realm="api"',
  },
  {
    name: "Allow",
    category: "response",
    description: "The methods the resource supports.",
    example: "Allow: GET, POST, HEAD",
  },
  {
    name: "Content-Range",
    category: "response",
    description: "Which part of the resource a partial response holds.",
    example: "Content-Range: bytes 0-1023/146515",
  },
  {
    name: "Link",
    category: "response",
    description: "Related resources, such as preload hints or pagination links.",
    example: "Link: </style.css>; rel=preload; as=style",
  },
  {
    name: "Server",
    category: "response",
    description: "The software that handled the request.",
    example: "Server: nginx",
  },
  {
    name: "Cache-Control",
    category: "caching",
    description: "Caching rules, such as how long a response stays fresh and who may store it.",
    example: "Cache-Control: public, max-age=3600, stale-while-revalidate=60",
  },
  {
    name: "ETag",
    category: "caching",
    description: "An identifier for this version of the resource, used to revalidate caches.",
    example: 'ETag: "33a64df5"',
  },
  {
    name: "Last-Modified",
    category: "caching",
    description: "When the resource last changed, used to revalidate caches.",
    example: "Last-Modified: Tue, 20 Oct 2026 10:00:00 GMT",
  },
  {
    name: "Expires",
    category: "caching",
    description: "A date after which the response is stale; Cache-Control max-age overrides it.",
    example: "Expires: Thu, 01 Dec 2026 16:00:00 GMT",
  },
  {
    name: "Age",
    category: "caching",
    description: "How many seconds the response has been in a shared cache.",
    example: "Age: 24",
  },
  {
    name: "Vary",
    category: "caching",
    description: "Request headers that change the response, so caches keep separate copies.",
    example: "Vary: Accept-Encoding, Accept-Language",
  },
  {
    name: "Strict-Transport-Security",
    category: "security",
    description: "Tells browsers to use only HTTPS for this host for a period.",
    example: "Strict-Transport-Security: max-age=63072000; includeSubDomains; preload",
  },
  {
    name: "Content-Security-Policy",
    category: "security",
    description: "Limits where scripts, styles, frames, and other resources may load from.",
    example: "Content-Security-Policy: default-src 'self'; img-src * data:",
  },
  {
    name: "X-Content-Type-Options",
    category: "security",
    description: "Stops browsers from guessing a different content type than the declared one.",
    example: "X-Content-Type-Options: nosniff",
  },
  {
    name: "X-Frame-Options",
    category: "security",
    description:
      "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.",
    example: "X-Frame-Options: DENY",
  },
  {
    name: "Referrer-Policy",
    category: "security",
    description: "How much of the current URL to send in the Referer header.",
    example: "Referrer-Policy: strict-origin-when-cross-origin",
  },
  {
    name: "Permissions-Policy",
    category: "security",
    description: "Turns browser features such as the camera or geolocation on or off.",
    example: "Permissions-Policy: camera=(), geolocation=(self)",
  },
  {
    name: "Cross-Origin-Opener-Policy",
    category: "security",
    description: "Isolates the page's window from cross-origin pages it opens or is opened by.",
    example: "Cross-Origin-Opener-Policy: same-origin",
  },
  {
    name: "Cross-Origin-Embedder-Policy",
    category: "security",
    description:
      "Requires embedded resources to allow being loaded, enabling cross-origin isolation.",
    example: "Cross-Origin-Embedder-Policy: require-corp",
  },
  {
    name: "Cross-Origin-Resource-Policy",
    category: "security",
    description: "Limits which sites may embed this resource.",
    example: "Cross-Origin-Resource-Policy: same-site",
  },
  {
    name: "Access-Control-Allow-Origin",
    category: "cors",
    description: "Which origin may read the response, or * for any.",
    example: "Access-Control-Allow-Origin: https://app.example.com",
  },
  {
    name: "Access-Control-Allow-Methods",
    category: "cors",
    description: "Methods allowed for the actual request, sent in preflight responses.",
    example: "Access-Control-Allow-Methods: GET, POST, PATCH",
  },
  {
    name: "Access-Control-Allow-Headers",
    category: "cors",
    description: "Request headers allowed for the actual request, sent in preflight responses.",
    example: "Access-Control-Allow-Headers: Content-Type, Authorization",
  },
  {
    name: "Access-Control-Allow-Credentials",
    category: "cors",
    description:
      "Whether the response may be read when the request includes cookies or credentials.",
    example: "Access-Control-Allow-Credentials: true",
  },
  {
    name: "Access-Control-Expose-Headers",
    category: "cors",
    description: "Response headers that scripts may read beyond the safe defaults.",
    example: "Access-Control-Expose-Headers: X-Request-Id",
  },
  {
    name: "Access-Control-Max-Age",
    category: "cors",
    description: "How many seconds a preflight result may be cached.",
    example: "Access-Control-Max-Age: 600",
  },
  {
    name: "Access-Control-Request-Method",
    category: "cors",
    description: "Sent in a preflight to say which method the actual request will use.",
    example: "Access-Control-Request-Method: PUT",
  },
  {
    name: "Access-Control-Request-Headers",
    category: "cors",
    description: "Sent in a preflight to list the headers the actual request will send.",
    example: "Access-Control-Request-Headers: Content-Type",
  },
] as const satisfies readonly HttpHeader[];
