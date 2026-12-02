interface HttpStatus {
  /** Heuristically cacheable without explicit freshness, per RFC 9110. */
  cacheable?: true;
  code: number;
  description: string;
  phrase: string;
  /** Commonly safe to retry later, ideally with backoff. */
  retryable?: true;
}

export const httpStatuses = [
  {
    code: 100,
    phrase: "Continue",
    description: "The server received the request headers and the client may send the body.",
  },
  {
    code: 101,
    phrase: "Switching Protocols",
    description: "The server is switching to the protocol the client asked for, such as WebSocket.",
  },
  {
    code: 102,
    phrase: "Processing",
    description: "WebDAV: the server accepted the request but has not finished it yet.",
  },
  {
    code: 103,
    phrase: "Early Hints",
    description: "Preliminary headers, such as preload links, sent before the final response.",
  },
  {
    code: 200,
    phrase: "OK",
    description: "The request succeeded and the body holds the result.",
    cacheable: true,
  },
  {
    code: 201,
    phrase: "Created",
    description: "A new resource was created, usually at the URL in the Location header.",
  },
  {
    code: 202,
    phrase: "Accepted",
    description: "The request was queued for processing that has not finished.",
  },
  {
    code: 203,
    phrase: "Non-Authoritative Information",
    description: "A proxy modified the origin server's successful response.",
    cacheable: true,
  },
  {
    code: 204,
    phrase: "No Content",
    description: "The request succeeded and there is no body, common after updates or deletes.",
    cacheable: true,
  },
  {
    code: 205,
    phrase: "Reset Content",
    description: "The request succeeded and the client should reset the form or view.",
  },
  {
    code: 206,
    phrase: "Partial Content",
    description: "The body holds only the byte ranges the Range header asked for.",
    cacheable: true,
  },
  {
    code: 207,
    phrase: "Multi-Status",
    description: "WebDAV: the body reports a separate status for each of several resources.",
  },
  {
    code: 208,
    phrase: "Already Reported",
    description: "WebDAV: members of this binding were already listed earlier in the response.",
  },
  {
    code: 226,
    phrase: "IM Used",
    description: "The response is the result of instance manipulations, such as a delta update.",
  },
  {
    code: 300,
    phrase: "Multiple Choices",
    description: "Several representations are available and the client may choose one.",
    cacheable: true,
  },
  {
    code: 301,
    phrase: "Moved Permanently",
    description: "The resource has a new permanent URL; clients may change POST to GET.",
    cacheable: true,
  },
  {
    code: 302,
    phrase: "Found",
    description: "The resource is temporarily at another URL; clients may change POST to GET.",
  },
  {
    code: 303,
    phrase: "See Other",
    description: "Fetch the result from another URL with GET, typically after a form POST.",
  },
  {
    code: 304,
    phrase: "Not Modified",
    description: "The cached copy is still valid, so no body is sent.",
  },
  {
    code: 305,
    phrase: "Use Proxy",
    description: "Deprecated: the resource had to be accessed through a proxy.",
  },
  {
    code: 307,
    phrase: "Temporary Redirect",
    description: "The resource is temporarily at another URL; repeat the same method and body.",
  },
  {
    code: 308,
    phrase: "Permanent Redirect",
    description: "The resource has a new permanent URL; repeat the same method and body.",
    cacheable: true,
  },
  {
    code: 400,
    phrase: "Bad Request",
    description: "The request is malformed, such as invalid syntax or parameters.",
  },
  {
    code: 401,
    phrase: "Unauthorized",
    description: "Authentication is missing or invalid; see the WWW-Authenticate header.",
  },
  {
    code: 402,
    phrase: "Payment Required",
    description: "Reserved for payment flows; some APIs use it for billing limits.",
  },
  {
    code: 403,
    phrase: "Forbidden",
    description: "The server understood the request but refuses it, even with credentials.",
  },
  {
    code: 404,
    phrase: "Not Found",
    description: "Nothing exists at this URL, or the server hides that it does.",
    cacheable: true,
  },
  {
    code: 405,
    phrase: "Method Not Allowed",
    description: "The resource does not support this method; the Allow header lists those it does.",
    cacheable: true,
  },
  {
    code: 406,
    phrase: "Not Acceptable",
    description: "No representation matches the request's Accept headers.",
  },
  {
    code: 407,
    phrase: "Proxy Authentication Required",
    description: "The client must authenticate with the proxy first.",
  },
  {
    code: 408,
    phrase: "Request Timeout",
    description: "The server gave up waiting for the client to finish sending the request.",
    retryable: true,
  },
  {
    code: 409,
    phrase: "Conflict",
    description:
      "The request conflicts with the resource's current state, such as an edit conflict.",
  },
  {
    code: 410,
    phrase: "Gone",
    description: "The resource was removed on purpose and will not come back.",
    cacheable: true,
  },
  {
    code: 411,
    phrase: "Length Required",
    description: "The request needs a Content-Length header.",
  },
  {
    code: 412,
    phrase: "Precondition Failed",
    description: "A conditional header such as If-Match did not hold.",
  },
  {
    code: 413,
    phrase: "Content Too Large",
    description: "The request body is larger than the server accepts.",
  },
  {
    code: 414,
    phrase: "URI Too Long",
    description: "The URL is longer than the server will process.",
    cacheable: true,
  },
  {
    code: 415,
    phrase: "Unsupported Media Type",
    description: "The server does not accept the body's Content-Type.",
  },
  {
    code: 416,
    phrase: "Range Not Satisfiable",
    description: "The requested byte range lies outside the resource.",
  },
  {
    code: 417,
    phrase: "Expectation Failed",
    description: "The server cannot meet the request's Expect header.",
  },
  {
    code: 418,
    phrase: "I'm a teapot",
    description: "An April Fools' joke code that some servers use to refuse requests playfully.",
  },
  {
    code: 421,
    phrase: "Misdirected Request",
    description: "The request reached a server that cannot answer for this host.",
  },
  {
    code: 422,
    phrase: "Unprocessable Content",
    description: "The body is well-formed but fails validation.",
  },
  { code: 423, phrase: "Locked", description: "WebDAV: the resource is locked." },
  {
    code: 424,
    phrase: "Failed Dependency",
    description: "WebDAV: the request failed because an earlier request failed.",
  },
  {
    code: 425,
    phrase: "Too Early",
    description:
      "The server will not process a request that might be replayed from TLS early data.",
    retryable: true,
  },
  {
    code: 426,
    phrase: "Upgrade Required",
    description: "The client must switch to another protocol named in the Upgrade header.",
  },
  {
    code: 428,
    phrase: "Precondition Required",
    description: "The server requires a conditional request to prevent lost updates.",
  },
  {
    code: 429,
    phrase: "Too Many Requests",
    description: "The client hit a rate limit; wait as long as Retry-After says.",
    retryable: true,
  },
  {
    code: 431,
    phrase: "Request Header Fields Too Large",
    description: "The headers, or a single header, are too large.",
  },
  {
    code: 451,
    phrase: "Unavailable For Legal Reasons",
    description: "The resource is blocked for legal reasons, such as a court order.",
  },
  {
    code: 500,
    phrase: "Internal Server Error",
    description: "An unexpected error occurred on the server.",
    retryable: true,
  },
  {
    code: 501,
    phrase: "Not Implemented",
    description: "The server does not support the functionality the request needs.",
    cacheable: true,
  },
  {
    code: 502,
    phrase: "Bad Gateway",
    description: "A gateway or proxy got an invalid response from the upstream server.",
    retryable: true,
  },
  {
    code: 503,
    phrase: "Service Unavailable",
    description:
      "The server is overloaded or down for maintenance; Retry-After may say for how long.",
    retryable: true,
  },
  {
    code: 504,
    phrase: "Gateway Timeout",
    description: "A gateway or proxy did not get a response from the upstream server in time.",
    retryable: true,
  },
  {
    code: 505,
    phrase: "HTTP Version Not Supported",
    description: "The server does not support the request's HTTP version.",
  },
  {
    code: 506,
    phrase: "Variant Also Negotiates",
    description: "The server's content negotiation is misconfigured.",
  },
  {
    code: 507,
    phrase: "Insufficient Storage",
    description: "WebDAV: the server cannot store what the request needs.",
  },
  {
    code: 508,
    phrase: "Loop Detected",
    description: "WebDAV: the server found an infinite loop while processing the request.",
  },
  {
    code: 510,
    phrase: "Not Extended",
    description: "The request needs further extensions to be fulfilled.",
  },
  {
    code: 511,
    phrase: "Network Authentication Required",
    description: "The client must sign in to the network first, as on a captive portal.",
  },
] as const satisfies readonly HttpStatus[];

export const httpStatusClasses = [
  { digit: 1, label: "Informational" },
  { digit: 2, label: "Success" },
  { digit: 3, label: "Redirection" },
  { digit: 4, label: "Client error" },
  { digit: 5, label: "Server error" },
] as const;
