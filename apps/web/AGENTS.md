# Web Application Guidelines

These guidelines apply to `apps/web` in addition to the root and `apps/` guidelines.

## Next.js application

- Use current stable Next.js and React 19 patterns, including Server Components and Server Actions where they simplify the interaction.
- Keep development HTTPS enabled.
- Put components shared across routes in `apps/web/components`. Co-locate route-only components in their owning App Router segment.
- Build the language picker with the shared shadcn/Base UI Select rather than a native or one-off dropdown.
- Provide complete, localized Next.js metadata for indexable pages, including canonical URLs, Open Graph data, X card data, robots directives, and structured data when relevant.
- Run every app and tool route as a native iOS app (see Native app replicas) and link them through the app switcher. Keep that chrome in route layouts so the home page does not hydrate or download it.
- Leave the home route’s presentation independent from the shared tool navigation.
- On pages outside the native apps, keep route identity in content, data visualization, and specialized controls; do not replace shared page backgrounds, typography, surface styling, or spacing with route-specific hard-coded values.
- Request-cache locale and translation composition used by metadata, layouts, and pages.
- Load exactly one stylesheet per page so no utility is sent twice. The root layout imports no CSS. `@workspace/ui/globals.css` is the shared base (preflight, tokens, color variables, base styles) with no sources of its own; pages outside the native apps live in the `app/[locale]/(site)` route group, whose layout imports `site.css`, and native apps load `components/ios/ios-utilities.css` through `IosAppFrame`. Each of those imports the base and lists its own `@source` paths. Keep route group names out of `@source` globs, where their parentheses do not match.
- Use `next/link` for internal application navigation.
- Use native and React/Next view transitions as progressive enhancement. Keep navigation usable without them and disable or minimize their animation for reduced-motion users.
- Read request-time data such as cookies only where a page needs it; shared layouts that can render without it stay static.

## Locale routing

- Put every page route under `app/[locale]`, whose layout is the root layout and sets `<html lang>`. Every locale, including English, is generated statically.
- Keep URLs free of locale codes for English: `proxy.ts` rewrites unprefixed URLs to the visitor's saved or browser language, redirects `/en/...` to the unprefixed URL, and keeps Open Graph images for unprefixed URLs in English because they are shared and cached.
- Read the current locale with `getRequestLocale()`, which uses `next/root-params`, instead of request headers or cookies, so pages stay static. Route handlers such as Open Graph images read `params` with `getRouteLocale(params)`.
- Compute request-time values such as the current date inside a Suspense boundary after `await connection()`, so the rest of the page still prerenders.

## Native app replicas

- Build native app replicas, such as Notes, Podcasts, Drop, Sudoku, MTA, and Stocks, and the browser tools (Chat, Open Graph, IP, JavaScript, JSON, SVG, Image, PDF, Video) inside the shared `IosAppFrame`. Single-screen tools, including the unlisted `/card`, use `NativeToolLayout` for their layout, which renders the screen and large title once, without explainer sections. It supplies Apple system color tokens, Liquid Glass material tokens, the system font stack, and the portal container that menus, alerts, and sheets render into.
- Style native apps with the iOS design tokens from `components/ios/ios-utilities.css`: Apple's text styles (`text-ios-body`, `text-ios-footnote`, and the rest, which set size, line height, and letter spacing together) the system colors (`bg-ios-grouped-cell`, `text-ios-secondary-label`), the corner radii (`rounded-ios-xs` through `rounded-ios-2xl`, and `rounded-ios-sheet`), and the elevations (`shadow-ios-raised`, `-floating`, `-overlay`, `-sheet`, `-button`, `-panel`). Use `iosFilledButtonClassName` for a screen's primary capsule button, the spacing scale for sizes (`h-13`, not `h-[52px]`), the safe-area utilities (`pb-safe-min-3.5`, `pt-safe-plus-16`, `pb-safe-keyboard-min-3.5`, `translate-y-above-keyboard`), and `ease-ios` or `ease-ios-bounce` for motion. Reach for arbitrary values only for one-off geometry. `oxlint-tailwindcss` enforces this: it rejects unknown or conflicting classes, non-canonical forms, arbitrary values that match a token, hard-coded colors, raw CSS variables that have a token, and the patterns listed under `tailwindcss/no-restricted-classes` in `.oxlintrc.json`.
- `/listening` (Now Playing from Spotify) is the one native route without a navigation bar: X loads it as the iframe of a player card, so it must fill any 16:9 frame from 343 × 193 up to a full window. Its app switcher button shows only when the page is opened directly, never inside the card, and because visitors arrive cold from a post, the sheet's code loads when the browser is idle rather than on the first tap. Size it with viewport units and `clamp()`, keep the `twitter:player` tags in its page metadata, and keep its Open Graph image's text clear of the center, where X draws a play button. It reads Spotify with `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_REFRESH_TOKEN`; `scripts/get-spotify-refresh-token.mts` creates the token.
- `/canvas` (one drawing everyone shares) uses the pens and toolbar from `drawesome` on a fixed-size white board, so ink looks the same on every device and in dark mode. Tool size has its own always-visible slider (`size-slider.tsx`) in place of the size control in the `drawesome` toolbar. Finished strokes and undos are operations: Trystero sends them to connected peers, and `/canvas-strokes.json` appends them to an Upstash Redis stream capped at its newest entries and separated by `VERCEL_ENV`. Save through that fixed route rather than a server action, and keep its path and body format compatible, because tabs opened before a deployment keep saving to it. Strokes are ordered by their `order` and `id`, never by arrival, so every browser paints the same result. Validate everything from peers with the parsers in `shared-stroke.ts`, and send painter names as list indices rather than text.
- Match the current iOS design language (iOS 26 Liquid Glass): floating glass bar buttons, toolbars, and tab bars over content with scroll-edge fades instead of opaque bars, using `iosGlassClassName` from `components/ios/ios-glass`.
- These routes intentionally run full screen like installed apps: no shared app bar, a full-viewport frame with safe-area insets, and native styling instead of the shared page canvas, surfaces, and site palette. Keep each app's tint as a CSS variable on its frame.
- Keep native replicas fast on phones: load popups (menus, alerts, sheets) on first use, subscribe to the narrowest store slice a component needs, keep navigation handlers stable, and reuse cached `Intl` formatters from `lib/intl-cache`.
- Reuse the primitives in `components/ios` for navigation bars, search fields, lists, segmented controls, menus, alerts, swipe actions, and stack transitions before adding route-specific chrome. Render the large-title navigation bar from the server page, outside the data's Suspense boundary, so the title and `<h1>` paint immediately and placeholders never repeat them.
- Link the native apps to each other and to the site's tools through the app switcher: pass `appSwitcher` (labels from `getAppSwitcherLabels`) to `IosAppFrame` in the app's layout and put `IosAppSwitcherButton` in the leading slot of the navigation bar on the app's root screens, so it always sits top left above the large title. Its sheet loads on first touch, hover, or focus, and its links prefetch their routes only on intent (`IosIntentPrefetchLink`), so opening it never prefetches every app at once.
- Give every screen a real path route, not a search parameter: `/podcasts/[show]` (an Apple-style `title-slug-id` segment), `/notes/[folderId]/[noteId]`. Keep query parameters for data filters such as a search query.
- Put persistent chrome (tab bars, toolbars, mini players, sheets, toasts) and app-wide state in the app's `layout.tsx`, so it stays in place while screens push and pop beneath it. Give bars a `view-transition-name` with the `ios-anchored` or `ios-toolbar` class so screen slides pass under them.
- For apps whose screens load server data, such as Podcasts, render each screen from its route's page inside `IosScreen`, wrap the layout in `IosNavigationProvider`, and navigate with `IosLink` or `useIosRouter`. Pushes and pops are router navigations tagged with `ios-nav-*` transition types; the provider replays browser back and forward to app-pushed entries as tagged navigations through the listener `instrumentation-client.ts` installs ahead of the router. Next.js keeps visited screens mounted in hidden `<Activity>` boundaries, and `IosScreen` restores their scroll position.
- For apps whose content lives only in the browser, such as Notes, render the screens from the layout and drive them with `useIosNavigation`, which changes the route in React state and writes the path through the History API after commit, so moving between screens never waits on the server. The route files exist so links and reloads open each screen directly.
- Push screens before their data arrives. Render what the app already knows immediately, load the rest through the route's Server Components, pass it to the client as a promise, and read it with `use()` inside Suspense boundaries wrapped in `IosRevealTransition`. Give every Suspense boundary a placeholder shaped like the content it replaces, and render placeholders for browser-stored data until hydration with `useIsHydrated` instead of letting sections pop in.
- Start at most one view transition per navigation. Reveal streamed content with CSS animations (`IosRevealTransition`) rather than `<ViewTransition>`, which would cut a running slide short, and avoid entry animations on content inside routes Next.js hides and shows again, since they replay.
- Bottom bars ride above the software keyboard with `translate-y-[calc(-1*var(--keyboard-inset,0px))]`, which `IosAppFrame` publishes, and subtract the same inset from their safe-area bottom padding.

## On-device AI

- Use only Chrome's built-in, on-device AI APIs (Prompt, Summarizer, Rewriter, Proofreader, Translator, Language Detector) so local-tool content never leaves the device. Never send it to a cloud model.
- Treat every AI feature as progressive enhancement that is invisible where unsupported: gate it with `useOnDeviceAi` and a probe from `defineOnDeviceAiProbe` that calls the API's `availability()` with the same options the feature uses (including the visitor's locale as the output language). It renders nothing on the server, during hydration, or when the browser reports `unavailable`.
- Load the code that creates sessions lazily, on first use, with `lazy()` and a preload on hover or focus. Keep option builders for probes in small `*-options.ts` files so probing does not pull in feature code.
- Create sessions inside a tap handler (or an effect that a tap started) so the browser may download the model, report progress through `useOnDeviceAiTask`, stream long outputs, validate structured results before applying them, and destroy sessions when done.
- Present results in `IosIntelligenceCard` with the shared labels from `getOnDeviceAiLabels`, and offer undo or confirmation before AI output replaces someone's content.
- The video editor's caption generation is the one exception that downloads a model: Whisper tiny through transformers.js, run in a worker, fetched only after a tap, and cached by the browser. Keep its download small (quantized weights, WebGPU encoder when available) and state the size before the tap. The ONNX Runtime wasm files are self-hosted under `public/vendor/onnxruntime-web/<version>` by `scripts/sync-video-assets.mts`.
- `/video` is cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`) so wasm can use threads, which also requires COEP on `/_next/static/chunks` for worker scripts. Load anything that page embeds from the same origin or from servers that allow credentialless requests.

## URL state

- Keep shareable, prefillable tool inputs in query parameters when the state belongs in the URL.
- Update lightweight query state without unnecessary route renders or browser-history entries.
- Treat submitted read-only query parameters as load intent and resolve them through Server Components. Never trigger mutations or other write side effects merely by opening a shared URL.
- Normalize remote URL inputs at the validation and fetch boundary, and avoid redundant navigation when the requested URL is already current.

## Local-only tools

- Keep sensitive local-tool input in browser memory when sharing or persistence is not required.
- Do not send local-tool content through Server Actions, API routes, query parameters, analytics, storage, or other network requests unless the feature explicitly requires it.
- Debounce expensive automatic validation, formatting, or derived previews so editing remains responsive.
- Move potentially expensive local parsing off the main thread and bound input size, nesting depth, and rendered node count.

## Daily games

- Seed daily content with the UTC date in `YYYY-MM-DD` form so every visitor receives the same puzzle for a given date and difficulty.
- Keep active game state, timers, and generated share images in the browser; do not send play data to the server.
- Prefer the native file-sharing API for result images and provide a local download fallback when file sharing is unavailable.
- Design game controls for touch first while preserving keyboard input and clear accessible labels.
- Isolate ticking timers from game boards so time updates do not rerender the full interaction tree.
- Keep device haptics explicit and feature-owned rather than adding them as a global atomic-button side effect.

## Live data tools

- Stream slow initial live-data requests behind stable Suspense fallbacks instead of blocking the page shell and heading.
- Drive internal read-only data through Server Components keyed by route params or search params. Use string-action `next/form` submissions or client navigation to update URL state, and debounce live-search navigation where appropriate.
- Do not use Server Actions or Route Handlers for internal reads. Reserve Server Actions for mutations and Route Handlers for external HTTP contracts such as webhooks, public APIs, redirects, or non-page responses.
- Render one responsive content tree; do not duplicate mobile and desktop trees and hide one with CSS.
- Pause periodic refreshes while the document is hidden, validate and rate-limit action inputs, and cache upstream data where freshness permits.
- Implement autocomplete inputs with complete combobox semantics and keyboard navigation.

## Remote URL previews

- Treat every submitted URL, redirect, DNS result, response, and discovered asset URL as untrusted.
- Accept only absolute public HTTP(S) URLs on standard ports without embedded credentials.
- Block loopback, private, link-local, reserved, multicast, local, and internal network targets for IPv4, IPv6, and IPv4-mapped IPv6.
- Resolve and validate every returned DNS address, pin the outbound request to a validated address, and support Node’s single-address and `all: true` lookup callback shapes.
- Revalidate every redirect and enforce strict redirect, timeout, response-size, content-type, and rate limits.
- Read only through the closing HTML `head` when metadata extraction does not require the response body.
- Sanitize discovered image URLs with the same public-network checks before rendering them.
- Do not proxy or store third-party preview images unless that hosting responsibility is explicitly accepted. Load validated images credentiallessly in the browser and preserve the visible failure state when the source disallows CORS.
- Preserve useful error categories such as invalid, unsafe, unreachable, non-HTML, oversized, missing metadata, and rate-limited instead of exposing internal errors.
- Prefer X-specific metadata for the X preview, with Open Graph values only as fallbacks.
- For `x.com` and `twitter.com` profile links, mirror X’s profile-card treatment by preferring the Open Graph profile image over the separately declared profile banner.
- Support established legacy aliases such as `twitter:image:src` and secure Open Graph image URLs when primary image tags are absent.
- Render previews at realistic social-feed card dimensions and adapt the image treatment to the declared card type.
- Measure remote preview work on the server and surface the completed duration alongside the normalized preview URL.
- Preserve all usable document-head metadata for raw inspection, including duplicate meta names, the document title, and canonical URL. Bound tag counts and value lengths before returning data from the server loader.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
