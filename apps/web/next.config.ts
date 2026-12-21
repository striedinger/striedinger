import type { NextConfig } from "next";

import { hasText } from "./lib/values";

const publicMetadataCacheControl =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

function createContentSecurityPolicy(frameAncestors: string) {
  return [
    `frame-ancestors ${frameAncestors}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const localizedPathPrefix = "/:locale(es|de|it|fr|pt|zh|ja)?";

const reportOnlyContentSecurityPolicyDirectives: ReadonlyArray<readonly [string, string]> = [
  ["default-src", "'self'"],
  ["script-src", "'self' 'unsafe-inline' 'wasm-unsafe-eval'"],
  ["style-src", "'self' 'unsafe-inline'"],
  ["img-src", "'self' data: blob: https:"],
  ["media-src", "'self' blob: https:"],
  ["font-src", "'self' data:"],
  ["connect-src", "'self' https://huggingface.co https://*.huggingface.co https://*.hf.co wss:"],
  ["worker-src", "'self' blob:"],
  ["frame-src", "'none'"],
  ["manifest-src", "'self'"],
  ["object-src", "'none'"],
  ["base-uri", "'self'"],
  ["form-action", "'self'"],
  ["require-trusted-types-for", "'script'"],
  ["report-uri", "/csp-report"],
  ["report-to", "csp"],
];

function createReportOnlyContentSecurityPolicy(
  overrides: Readonly<Record<string, string | null>> = {},
) {
  return reportOnlyContentSecurityPolicyDirectives
    .flatMap(function applyOverride([directive, value]) {
      const overriddenValue = Object.hasOwn(overrides, directive) ? overrides[directive] : value;
      return hasText(overriddenValue) ? [`${directive} ${overriddenValue}`] : [];
    })
    .join("; ");
}

const permissionsPolicy = [
  "bluetooth=()",
  "browsing-topics=()",
  "hid=()",
  "payment=()",
  "serial=()",
  "usb=()",
].join(", ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: {
    imageSizes: [16, 32, 48, 64, 96, 128, 160, 192, 256, 320, 384],
    qualities: [60, 75],
    remotePatterns: [
      { protocol: "https", hostname: "**.mzstatic.com" },
      { protocol: "https", hostname: "i.scdn.co" },
    ],
  },
  poweredByHeader: false,
  reactCompiler: true,
  headers() {
    return Promise.resolve([
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: createContentSecurityPolicy("'none'") },
          {
            key: "Content-Security-Policy-Report-Only",
            value: createReportOnlyContentSecurityPolicy(),
          },
          { key: "Permissions-Policy", value: permissionsPolicy },
          { key: "Reporting-Endpoints", value: 'csp="/csp-report"' },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: `${localizedPathPrefix}/tools/http-request`,
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: createReportOnlyContentSecurityPolicy({ "connect-src": "'self' https:" }),
          },
        ],
      },
      {
        source: `${localizedPathPrefix}/mta/map`,
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: createReportOnlyContentSecurityPolicy({
              "connect-src": "'self' https://tiles.openfreemap.org",
            }),
          },
        ],
      },
      {
        source: `${localizedPathPrefix}/tools/code-playground`,
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: createReportOnlyContentSecurityPolicy({ "require-trusted-types-for": null }),
          },
        ],
      },
      {
        source: `${localizedPathPrefix}/listening`,
        headers: [
          {
            key: "Content-Security-Policy",
            value: createContentSecurityPolicy(
              "https://x.com https://*.x.com https://twitter.com https://*.twitter.com",
            ),
          },
        ],
      },
      {
        source: "/vendor/qpdf-run/0.2.1/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source:
          "/:path(robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|icon\\.svg|opengraph-image)",
        headers: [{ key: "Cache-Control", value: publicMetadataCacheControl }],
      },
      {
        source: "/:path*/opengraph-image",
        headers: [{ key: "Cache-Control", value: publicMetadataCacheControl }],
      },
      {
        source: `${localizedPathPrefix}/listening/opengraph-image`,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=30, stale-while-revalidate=300",
          },
        ],
      },
      {
        source: "/vendor/pdfjs-dist/:version/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/vendor/maplibre-gl/:version/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/vendor/onnxruntime-web/:version/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/_next/static/chunks/:path*",
        headers: [{ key: "Cross-Origin-Embedder-Policy", value: "credentialless" }],
      },
      {
        source: `${localizedPathPrefix}/video`,
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
        ],
      },
      {
        source: "/vendor/jsquash-avif/:version/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/vendor/jsquash-avif/:version/worker.js",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
    ]);
  },
  transpilePackages: ["@workspace/icons", "@workspace/i18n", "@workspace/ui"],
};

export default nextConfig;
