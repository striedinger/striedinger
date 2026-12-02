import { defineMessages } from "@workspace/i18n";

export const messages = defineMessages({
  Permissions: "Permissions",
  Owner: "Owner",
  Group: "Group",
  Others: "Others",
  Read: "Read",
  Write: "Write",
  Execute: "Execute",
  "Special bits": "Special bits",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Octal",
  Symbolic: "Symbolic",
  "Not a valid mode.": "Not a valid mode.",
  Command: "Command",
  "File or folder": "File or folder",
  "Apply to folder contents (-R)": "Apply to folder contents (-R)",
  "Octal command": "Octal command",
  "Symbolic command": "Symbolic command",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Owner reads and writes; everyone else reads. Typical for files.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Owner has full access; everyone else reads and runs. Typical for programs and folders.",
  "Only the owner reads and writes. For private files.":
    "Only the owner reads and writes. For private files.",
  "Only the owner has access. For private folders and scripts.":
    "Only the owner has access. For private folders and scripts.",
  "Only the owner can read. For keys and secrets.":
    "Only the owner can read. For keys and secrets.",
  "Owner and group read and write; others read. For shared project files.":
    "Owner and group read and write; others read. For shared project files.",
  "Everyone can read, write, and run. Avoid this.":
    "Everyone can read, write, and run. Avoid this.",
  "Anyone on the system can change this file.": "Anyone on the system can change this file.",
  Umask: "Umask",
  "New files": "New files",
  "New folders": "New folders",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "The umask removes permissions from the defaults: 666 for files and 777 for folders.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.",
  Editor: "Editor",
  Run: "Run",
  "Auto-run": "Auto-run",
  Template: "Template",
  Blank: "Blank",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Console",
  "No console output yet.": "No console output yet.",
  "Preview of your code": "Preview of your code",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Run updates the preview; with auto-run on, it updates shortly after you stop typing.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.",
  Code: "Code",
  "Paste or type code": "Paste or type code",
  Language: "Language",
  "Auto-detect": "Auto-detect",
  "Auto-detect ({language})": "Auto-detect ({language})",
  Theme: "Theme",
  Daylight: "Daylight",
  Paper: "Paper",
  Midnight: "Midnight",
  Ocean: "Ocean",
  Ember: "Ember",
  Forest: "Forest",
  "Font size": "Font size",
  "Line numbers": "Line numbers",
  "Window controls": "Window controls",
  Title: "Title",
  Optional: "Optional",
  Layout: "Layout",
  "Fixed width": "Fixed width",
  Gradient: "Gradient",
  "Solid color": "Solid color",
  Transparent: "Transparent",
  Colors: "Colors",
  Sunset: "Sunset",
  Grape: "Grape",
  Mint: "Mint",
  Peach: "Peach",
  Slate: "Slate",
  "Download PNG": "Download PNG",
  "Download SVG": "Download SVG",
  "Copy image": "Copy image",
  "Could not copy the image.": "Could not copy the image.",
  "Image of the code": "Image of the code",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.",
  Search: "Search",
  Cancel: "Cancel",
  "Clear text": "Clear text",
  Section: "Section",
  "Status codes": "Status codes",
  Headers: "Headers",
  "MIME types": "MIME types",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Request",
  Response: "Response",
  Caching: "Caching",
  Security: "Security",
  CORS: "CORS",
  Retryable: "Retryable",
  "Cacheable by default": "Cacheable by default",
  Example: "Example",
  Extension: "Extension",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Delete",
  "No results for “{query}”.": "No results for “{query}”.",
  "Showing the first {count} matches. Search to narrow the list.":
    "Showing the first {count} matches. Search to narrow the list.",
  Informational: "Informational",
  Success: "Success",
  Redirection: "Redirection",
  "Client error": "Client error",
  "Server error": "Server error",
  "The server received the request headers and the client may send the body.":
    "The server received the request headers and the client may send the body.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "The server is switching to the protocol the client asked for, such as WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV: the server accepted the request but has not finished it yet.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "Preliminary headers, such as preload links, sent before the final response.",
  "The request succeeded and the body holds the result.":
    "The request succeeded and the body holds the result.",
  "A new resource was created, usually at the URL in the Location header.":
    "A new resource was created, usually at the URL in the Location header.",
  "The request was queued for processing that has not finished.":
    "The request was queued for processing that has not finished.",
  "A proxy modified the origin server's successful response.":
    "A proxy modified the origin server's successful response.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "The request succeeded and there is no body, common after updates or deletes.",
  "The request succeeded and the client should reset the form or view.":
    "The request succeeded and the client should reset the form or view.",
  "The body holds only the byte ranges the Range header asked for.":
    "The body holds only the byte ranges the Range header asked for.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV: the body reports a separate status for each of several resources.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV: members of this binding were already listed earlier in the response.",
  "The response is the result of instance manipulations, such as a delta update.":
    "The response is the result of instance manipulations, such as a delta update.",
  "Several representations are available and the client may choose one.":
    "Several representations are available and the client may choose one.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "The resource has a new permanent URL; clients may change POST to GET.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "The resource is temporarily at another URL; clients may change POST to GET.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Fetch the result from another URL with GET, typically after a form POST.",
  "The cached copy is still valid, so no body is sent.":
    "The cached copy is still valid, so no body is sent.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Deprecated: the resource had to be accessed through a proxy.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "The resource is temporarily at another URL; repeat the same method and body.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "The resource has a new permanent URL; repeat the same method and body.",
  "The request is malformed, such as invalid syntax or parameters.":
    "The request is malformed, such as invalid syntax or parameters.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "Authentication is missing or invalid; see the WWW-Authenticate header.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Reserved for payment flows; some APIs use it for billing limits.",
  "The server understood the request but refuses it, even with credentials.":
    "The server understood the request but refuses it, even with credentials.",
  "Nothing exists at this URL, or the server hides that it does.":
    "Nothing exists at this URL, or the server hides that it does.",
  "The resource does not support this method; the Allow header lists those it does.":
    "The resource does not support this method; the Allow header lists those it does.",
  "No representation matches the request's Accept headers.":
    "No representation matches the request's Accept headers.",
  "The client must authenticate with the proxy first.":
    "The client must authenticate with the proxy first.",
  "The server gave up waiting for the client to finish sending the request.":
    "The server gave up waiting for the client to finish sending the request.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "The request conflicts with the resource's current state, such as an edit conflict.",
  "The resource was removed on purpose and will not come back.":
    "The resource was removed on purpose and will not come back.",
  "The request needs a Content-Length header.": "The request needs a Content-Length header.",
  "A conditional header such as If-Match did not hold.":
    "A conditional header such as If-Match did not hold.",
  "The request body is larger than the server accepts.":
    "The request body is larger than the server accepts.",
  "The URL is longer than the server will process.":
    "The URL is longer than the server will process.",
  "The server does not accept the body's Content-Type.":
    "The server does not accept the body's Content-Type.",
  "The requested byte range lies outside the resource.":
    "The requested byte range lies outside the resource.",
  "The server cannot meet the request's Expect header.":
    "The server cannot meet the request's Expect header.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "An April Fools' joke code that some servers use to refuse requests playfully.",
  "The request reached a server that cannot answer for this host.":
    "The request reached a server that cannot answer for this host.",
  "The body is well-formed but fails validation.": "The body is well-formed but fails validation.",
  "WebDAV: the resource is locked.": "WebDAV: the resource is locked.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV: the request failed because an earlier request failed.",
  "The server will not process a request that might be replayed from TLS early data.":
    "The server will not process a request that might be replayed from TLS early data.",
  "The client must switch to another protocol named in the Upgrade header.":
    "The client must switch to another protocol named in the Upgrade header.",
  "The server requires a conditional request to prevent lost updates.":
    "The server requires a conditional request to prevent lost updates.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "The client hit a rate limit; wait as long as Retry-After says.",
  "The headers, or a single header, are too large.":
    "The headers, or a single header, are too large.",
  "The resource is blocked for legal reasons, such as a court order.":
    "The resource is blocked for legal reasons, such as a court order.",
  "An unexpected error occurred on the server.": "An unexpected error occurred on the server.",
  "The server does not support the functionality the request needs.":
    "The server does not support the functionality the request needs.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "A gateway or proxy got an invalid response from the upstream server.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "The server is overloaded or down for maintenance; Retry-After may say for how long.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "A gateway or proxy did not get a response from the upstream server in time.",
  "The server does not support the request's HTTP version.":
    "The server does not support the request's HTTP version.",
  "The server's content negotiation is misconfigured.":
    "The server's content negotiation is misconfigured.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV: the server cannot store what the request needs.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV: the server found an infinite loop while processing the request.",
  "The request needs further extensions to be fulfilled.":
    "The request needs further extensions to be fulfilled.",
  "The client must sign in to the network first, as on a captive portal.":
    "The client must sign in to the network first, as on a captive portal.",
  "Media types the client can handle, in order of preference.":
    "Media types the client can handle, in order of preference.",
  "Compression formats the client understands.": "Compression formats the client understands.",
  "Languages the user prefers for the response.": "Languages the user prefers for the response.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Credentials that authenticate the client, such as a bearer token.",
  "The media type of the body, in requests and responses.":
    "The media type of the body, in requests and responses.",
  "The size of the body in bytes.": "The size of the body in bytes.",
  "Cookies the browser stored for this site.": "Cookies the browser stored for this site.",
  "The host and port the request is for; required in HTTP/1.1.":
    "The host and port the request is for; required in HTTP/1.1.",
  "Makes the request conditional on the ETag having changed.":
    "Makes the request conditional on the ETag having changed.",
  "Makes the request conditional on the resource changing after a date.":
    "Makes the request conditional on the resource changing after a date.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "The scheme, host, and port that started a cross-origin or POST request.",
  "The address of the page that linked to or requested the resource.":
    "The address of the page that linked to or requested the resource.",
  "Identifies the client software making the request.":
    "Identifies the client software making the request.",
  "Asks for only part of the resource, by byte range.":
    "Asks for only part of the resource, by byte range.",
  "Tells the server whether the request came from the same site or another one.":
    "Tells the server whether the request came from the same site or another one.",
  "The client IP addresses a request passed through proxies for.":
    "The client IP addresses a request passed through proxies for.",
  "The compression applied to the body.": "The compression applied to the body.",
  "Whether to show the body inline or download it, and its file name.":
    "Whether to show the body inline or download it, and its file name.",
  "Where to go next after a redirect or a 201 Created.":
    "Where to go next after a redirect or a 201 Created.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Stores a cookie in the browser, with its scope and lifetime.",
  "How long to wait before trying again, in seconds or as a date.":
    "How long to wait before trying again, in seconds or as a date.",
  "How to authenticate, sent with 401 responses.": "How to authenticate, sent with 401 responses.",
  "The methods the resource supports.": "The methods the resource supports.",
  "Which part of the resource a partial response holds.":
    "Which part of the resource a partial response holds.",
  "Related resources, such as preload hints or pagination links.":
    "Related resources, such as preload hints or pagination links.",
  "The software that handled the request.": "The software that handled the request.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Caching rules, such as how long a response stays fresh and who may store it.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "An identifier for this version of the resource, used to revalidate caches.",
  "When the resource last changed, used to revalidate caches.":
    "When the resource last changed, used to revalidate caches.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "A date after which the response is stale; Cache-Control max-age overrides it.",
  "How many seconds the response has been in a shared cache.":
    "How many seconds the response has been in a shared cache.",
  "Request headers that change the response, so caches keep separate copies.":
    "Request headers that change the response, so caches keep separate copies.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Tells browsers to use only HTTPS for this host for a period.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Limits where scripts, styles, frames, and other resources may load from.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Stops browsers from guessing a different content type than the declared one.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.",
  "How much of the current URL to send in the Referer header.":
    "How much of the current URL to send in the Referer header.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Turns browser features such as the camera or geolocation on or off.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Isolates the page's window from cross-origin pages it opens or is opened by.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Requires embedded resources to allow being loaded, enabling cross-origin isolation.",
  "Limits which sites may embed this resource.": "Limits which sites may embed this resource.",
  "Which origin may read the response, or * for any.":
    "Which origin may read the response, or * for any.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Methods allowed for the actual request, sent in preflight responses.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "Request headers allowed for the actual request, sent in preflight responses.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Whether the response may be read when the request includes cookies or credentials.",
  "Response headers that scripts may read beyond the safe defaults.":
    "Response headers that scripts may read beyond the safe defaults.",
  "How many seconds a preflight result may be cached.":
    "How many seconds a preflight result may be cached.",
  "Sent in a preflight to say which method the actual request will use.":
    "Sent in a preflight to say which method the actual request will use.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Sent in a preflight to list the headers the actual request will send.",
  Null: "Null",
  "Start of Heading": "Start of Heading",
  "Start of Text": "Start of Text",
  "End of Text": "End of Text",
  "End of Transmission": "End of Transmission",
  Enquiry: "Enquiry",
  Acknowledge: "Acknowledge",
  Bell: "Bell",
  Backspace: "Backspace",
  "Horizontal Tab": "Horizontal Tab",
  "Line Feed": "Line Feed",
  "Vertical Tab": "Vertical Tab",
  "Form Feed": "Form Feed",
  "Carriage Return": "Carriage Return",
  "Shift Out": "Shift Out",
  "Shift In": "Shift In",
  "Data Link Escape": "Data Link Escape",
  "Device Control 1 (XON)": "Device Control 1 (XON)",
  "Device Control 2": "Device Control 2",
  "Device Control 3 (XOFF)": "Device Control 3 (XOFF)",
  "Device Control 4": "Device Control 4",
  "Negative Acknowledge": "Negative Acknowledge",
  "Synchronous Idle": "Synchronous Idle",
  "End of Transmission Block": "End of Transmission Block",
  "End of Medium": "End of Medium",
  Substitute: "Substitute",
  Escape: "Escape",
  "File Separator": "File Separator",
  "Group Separator": "Group Separator",
  "Record Separator": "Record Separator",
  "Unit Separator": "Unit Separator",
  "Set up": "Set up",
  "Stage and commit": "Stage and commit",
  Branches: "Branches",
  Remotes: "Remotes",
  History: "History",
  "Stash and tags": "Stash and tags",
  Undo: "Undo",
  "Create a new repository in the current folder.":
    "Create a new repository in the current folder.",
  "Copy a remote repository to your machine.": "Copy a remote repository to your machine.",
  "Set the name recorded in your commits.": "Set the name recorded in your commits.",
  "Set the email recorded in your commits.": "Set the email recorded in your commits.",
  "Show changed, staged, and untracked files.": "Show changed, staged, and untracked files.",
  "Stage a file's changes for the next commit.": "Stage a file's changes for the next commit.",
  "Choose which changes to stage, piece by piece.":
    "Choose which changes to stage, piece by piece.",
  "Record the staged changes with a message.": "Record the staged changes with a message.",
  "Show changes that are not staged yet.": "Show changes that are not staged yet.",
  "Show changes that are staged for the next commit.":
    "Show changes that are staged for the next commit.",
  "Stop tracking a file but keep it on disk.": "Stop tracking a file but keep it on disk.",
  "List local branches.": "List local branches.",
  "Create a branch and switch to it.": "Create a branch and switch to it.",
  "Switch to an existing branch.": "Switch to an existing branch.",
  "Merge another branch into the current one.": "Merge another branch into the current one.",
  "Replay your commits on top of another branch.": "Replay your commits on top of another branch.",
  "Apply one commit from elsewhere to the current branch.":
    "Apply one commit from elsewhere to the current branch.",
  "Delete a branch that has been merged.": "Delete a branch that has been merged.",
  "List remotes and their URLs.": "List remotes and their URLs.",
  "Download new commits and branches without changing your work.":
    "Download new commits and branches without changing your work.",
  "Fetch the remote branch and integrate it into the current one.":
    "Fetch the remote branch and integrate it into the current one.",
  "Publish a branch and track it.": "Publish a branch and track it.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Overwrite the remote branch only if nobody else pushed to it.",
  "Delete a branch on the remote.": "Delete a branch on the remote.",
  "Show history as a compact graph.": "Show history as a compact graph.",
  "Show a commit's message and changes.": "Show a commit's message and changes.",
  "Show who last changed each line of a file.": "Show who last changed each line of a file.",
  "List every position HEAD has been at, including lost commits.":
    "List every position HEAD has been at, including lost commits.",
  "Search history for the commit that introduced a bug.":
    "Search history for the commit that introduced a bug.",
  "Set aside uncommitted changes and clean the working tree.":
    "Set aside uncommitted changes and clean the working tree.",
  "Reapply the most recent stash and remove it.": "Reapply the most recent stash and remove it.",
  "List saved stashes.": "List saved stashes.",
  "Tag the current commit.": "Tag the current commit.",
  "Publish all local tags.": "Publish all local tags.",
  "Discard unstaged changes to a file.": "Discard unstaged changes to a file.",
  "Unstage a file but keep its changes.": "Unstage a file but keep its changes.",
  "Bring back a file as it was in an earlier commit.":
    "Bring back a file as it was in an earlier commit.",
  "Add forgotten staged changes to the last commit.":
    "Add forgotten staged changes to the last commit.",
  "Rewrite the last commit's message.": "Rewrite the last commit's message.",
  "Undo the last commit and keep its changes staged.":
    "Undo the last commit and keep its changes staged.",
  "Throw away the last commit and its changes.": "Throw away the last commit and its changes.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Create a new commit that undoes an earlier one, safe for shared branches.",
  "Undo a merge or rebase that just finished.": "Undo a merge or rebase that just finished.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Go back to where HEAD was before the last change, using the reflog.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Recover a deleted branch from a commit found in the reflog.",
  "Delete untracked files and folders.": "Delete untracked files and folders.",
  Commit: "Commit",
  Branch: "Branch",
  Templates: "Templates",
  "Custom lines": "Custom lines",
  "One pattern per line": "One pattern per line",
  "Duplicate patterns are removed, keeping the first one.":
    "Duplicate patterns are removed, keeping the first one.",
  "Choose templates or add your own lines.": "Choose templates or add your own lines.",
  "Commit type": "Commit type",
  "Short description": "Short description",
  "add login form": "add login form",
  Body: "Body",
  "Explain what changed and why.": "Explain what changed and why.",
  "Breaking change": "Breaking change",
  "What breaks and how to migrate": "What breaks and how to migrate",
  Issues: "Issues",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Commit message",
  "Header: {count} of 72 characters": "Header: {count} of 72 characters",
  "Looks good.": "Looks good.",
  "Add a short description.": "Add a short description.",
  "Keep the header under 72 characters.": "Keep the header under 72 characters.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Use the imperative mood, such as “add” instead of “added” or “adds”.",
  "Start the description with a lowercase letter.":
    "Start the description with a lowercase letter.",
  "Leave out the period at the end of the description.":
    "Leave out the period at the end of the description.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.",
  "A new feature": "A new feature",
  "A bug fix": "A bug fix",
  "Documentation only": "Documentation only",
  "Formatting that does not change behavior": "Formatting that does not change behavior",
  "A code change that is neither a fix nor a feature":
    "A code change that is neither a fix nor a feature",
  "A performance improvement": "A performance improvement",
  "Adding or fixing tests": "Adding or fixing tests",
  "Build system or dependencies": "Build system or dependencies",
  "Continuous integration": "Continuous integration",
  "Maintenance that does not touch source or tests":
    "Maintenance that does not touch source or tests",
  "Reverts an earlier commit": "Reverts an earlier commit",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Description",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Hyphen",
  Underscore: "Underscore",
  "Maximum length": "Maximum length",
  "Branch name": "Branch name",
  "Import cURL": "Import cURL",
  "Paste a cURL command": "Paste a cURL command",
  Import: "Import",
  "This cURL command could not be read: {error}": "This cURL command could not be read: {error}",
  "Imported the cURL command.": "Imported the cURL command.",
  Method: "Method",
  Send: "Send",
  "Sending…": "Sending…",
  Params: "Params",
  Auth: "Auth",
  Value: "Value",
  Enabled: "Enabled",
  "Add parameter": "Add parameter",
  "Add header": "Add header",
  "Add field": "Add field",
  "Query parameters": "Query parameters",
  "Request headers": "Request headers",
  Authentication: "Authentication",
  Basic: "Basic",
  "Bearer token": "Bearer token",
  Username: "Username",
  Password: "Password",
  "Body type": "Body type",
  JSON: "JSON",
  "Form URL-encoded": "Form URL-encoded",
  "Multipart form": "Multipart form",
  "Raw text": "Raw text",
  "Form fields": "Form fields",
  "This is not valid JSON; it will be sent as written.":
    "This is not valid JSON; it will be sent as written.",
  "Set the Content-Type header for raw bodies.": "Set the Content-Type header for raw bodies.",
  Status: "Status",
  Time: "Time",
  Pretty: "Pretty",
  Raw: "Raw",
  "Redirected to {url}": "Redirected to {url}",
  "The response is longer than shown; only the first part is displayed.":
    "The response is longer than shown; only the first part is displayed.",
  "This response is binary and cannot be shown as text.":
    "This response is binary and cannot be shown as text.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.",
  "The request timed out or was canceled.": "The request timed out or was canceled.",
  "Enter a URL that starts with http:// or https://.":
    "Enter a URL that starts with http:// or https://.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.",
  Subnet: "Subnet",
  Range: "Range",
  IPv6: "IPv6",
  Convert: "Convert",
  "Address and prefix": "Address and prefix",
  "Prefix length": "Prefix length",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.",
  Network: "Network",
  Netmask: "Netmask",
  "Wildcard mask": "Wildcard mask",
  Broadcast: "Broadcast",
  "First usable host": "First usable host",
  "Last usable host": "Last usable host",
  "Usable hosts": "Usable hosts",
  "Total addresses": "Total addresses",
  "Netmask in binary": "Netmask in binary",
  "Address in binary": "Address in binary",
  Class: "Class",
  "Address type": "Address type",
  "Network to split": "Network to split",
  "Split by": "Split by",
  "Number of subnets": "Number of subnets",
  "Hosts per subnet": "Hosts per subnet",
  Count: "Count",
  "{count} subnets of /{prefix}": "{count} subnets of /{prefix}",
  "Showing the first {count}.": "Showing the first {count}.",
  "The new prefix must be between the network's prefix and /32.":
    "The new prefix must be between the network's prefix and /32.",
  "First address": "First address",
  "Last address": "Last address",
  "Enter two IPv4 addresses with the first not after the last.":
    "Enter two IPv4 addresses with the first not after the last.",
  "{count} CIDR blocks cover this range.": "{count} CIDR blocks cover this range.",
  "CIDR blocks": "CIDR blocks",
  "IPv6 address and prefix": "IPv6 address and prefix",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Enter an IPv6 address, optionally with a prefix such as /64.",
  Compressed: "Compressed",
  Expanded: "Expanded",
  "First address in prefix": "First address in prefix",
  "Last address in prefix": "Last address in prefix",
  "Addresses in prefix": "Addresses in prefix",
  "Embedded IPv4": "Embedded IPv4",
  "Reverse DNS name": "Reverse DNS name",
  "As an integer": "As an integer",
  "IPv4 address in any format": "IPv4 address in any format",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.",
  "Dotted decimal": "Dotted decimal",
  Integer: "Integer",
  "Dotted hexadecimal": "Dotted hexadecimal",
  "Dotted octal": "Dotted octal",
  "IPv4-mapped IPv6": "IPv4-mapped IPv6",
  "IPv4-mapped IPv6 (hex)": "IPv4-mapped IPv6 (hex)",
  Public: "Public",
  Private: "Private",
  "Shared address space (CGNAT)": "Shared address space (CGNAT)",
  Loopback: "Loopback",
  "Link-local": "Link-local",
  Documentation: "Documentation",
  Benchmarking: "Benchmarking",
  Multicast: "Multicast",
  Reserved: "Reserved",
  "This network": "This network",
  Unspecified: "Unspecified",
  "IPv4-mapped": "IPv4-mapped",
  "IPv4/IPv6 translation (NAT64)": "IPv4/IPv6 translation (NAT64)",
  Discard: "Discard",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Unique local (ULA)",
  "Site-local (deprecated)": "Site-local (deprecated)",
  "Global unicast": "Global unicast",
  Yes: "Yes",
  No: "No",
  "Keyboard capture area": "Keyboard capture area",
  "Click here, then press keys.": "Click here, then press keys.",
  "Press any key": "Press any key",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.",
  "Last event": "Last event",
  Key: "Key",
  Location: "Location",
  Standard: "Standard",
  Left: "Left",
  Right: "Right",
  Numpad: "Numpad",
  Modifiers: "Modifiers",
  Repeat: "Repeat",
  Composing: "Composing",
  Shortcut: "Shortcut",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode and which are deprecated; use key and code in new code.",
  Keyboard: "Keyboard",
  "Keys pressed so far: {count}": "Keys pressed so far: {count}",
  "Event log": "Event log",
  "No events yet.": "No events yet.",
  "Base {base}": "Base {base}",
  "Custom base": "Custom base",
  "Group digits": "Group digits",
  "Uppercase letters": "Uppercase letters",
  "Not a valid number in base {base}.": "Not a valid number in base {base}.",
  "Two's complement": "Two's complement",
  "Bit width": "Bit width",
  "{bits} bits": "{bits} bits",
  Signed: "Signed",
  Unsigned: "Unsigned",
  "Does not fit in {bits} bits.": "Does not fit in {bits} bits.",
  "Text as bytes": "Text as bytes",
  "Bit length": "Bit length",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Type a number in any field; the others update as you type. Numbers of any size are supported.",
  "Not a valid semantic version.": "Not a valid semantic version.",
  Major: "Major",
  Minor: "Minor",
  Patch: "Patch",
  Prerelease: "Prerelease",
  "Build metadata": "Build metadata",
  "Loose parsing": "Loose parsing",
  "Include prereleases in ranges": "Include prereleases in ranges",
  "Next versions": "Next versions",
  "Prerelease identifier": "Prerelease identifier",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "Compare",
  "First version": "First version",
  "Second version": "Second version",
  "{first} is lower than {second}.": "{first} is lower than {second}.",
  "{first} is higher than {second}.": "{first} is higher than {second}.",
  "{first} equals {second}.": "{first} equals {second}.",
  "They differ in: {part}.": "They differ in: {part}.",
  "npm range": "npm range",
  "Not a valid range.": "Not a valid range.",
  Means: "Means",
  Comparators: "Comparators",
  "Lowest matching version": "Lowest matching version",
  "any version": "any version",
  "at least {version}": "at least {version}",
  "greater than {version}": "greater than {version}",
  "lower than {version}": "lower than {version}",
  "at most {version}": "at most {version}",
  "exactly {version}": "exactly {version}",
  "Versions to check": "Versions to check",
  "One version per line": "One version per line",
  "Does not match": "Does not match",
  "Highest match: {version}": "Highest match: {version}",
  "No version matches.": "No version matches.",
  Sort: "Sort",
  "Versions to sort": "Versions to sort",
  Ascending: "Ascending",
  Descending: "Descending",
  Sorted: "Sorted",
  "Ignored lines that are not versions: {lines}": "Ignored lines that are not versions: {lines}",
  Parse: "Parse",
  Build: "Build",
  UTM: "UTM",
  Clean: "Clean",
  GitHub: "GitHub",
  "This is not a valid URL.": "This is not a valid URL.",
  Protocol: "Protocol",
  Host: "Host",
  Hostname: "Hostname",
  "Unicode hostname": "Unicode hostname",
  Port: "Port",
  "Default ({port})": "Default ({port})",
  Path: "Path",
  Origin: "Origin",
  Fragment: "Fragment",
  "Path segments": "Path segments",
  "Query parameters ({count})": "Query parameters ({count})",
  "No query parameters.": "No query parameters.",
  "Base URL (optional)": "Base URL (optional)",
  Parameters: "Parameters",
  "Array style": "Array style",
  "Repeat name (a=1&a=2)": "Repeat name (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Brackets (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Index (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Comma (a=1,2)",
  "Spaces as +": "Spaces as +",
  "Query string": "Query string",
  "Full URL": "Full URL",
  "Website URL": "Website URL",
  "Campaign source": "Campaign source",
  "Campaign medium": "Campaign medium",
  "Campaign name": "Campaign name",
  "Campaign term": "Campaign term",
  "Campaign content": "Campaign content",
  "Campaign ID": "Campaign ID",
  Newsletter: "Newsletter",
  "QR code": "QR code",
  "Tagged URL": "Tagged URL",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "Source, medium, and campaign are the fields analytics tools rely on.",
  "URLs to clean": "URLs to clean",
  "One URL per line": "One URL per line",
  "Cleaned URLs": "Cleaned URLs",
  "Removed {count} tracking parameters.": "Removed {count} tracking parameters.",
  "Parameters to remove": "Parameters to remove",
  "Tap a parameter to keep it.": "Tap a parameter to keep it.",
  "Also remove": "Also remove",
  "Names separated by commas; end with * to match a prefix.":
    "Names separated by commas; end with * to match a prefix.",
  "GitHub link": "GitHub link",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Paste a repository, folder, file, raw, or SSH link from GitHub.",
  Repository: "Repository",
  "Branch or ref": "Branch or ref",
  "Default branch": "Default branch",
  "Repository page": "Repository page",
  "Raw file": "Raw file",
  "File page": "File page",
  "Folder page": "Folder page",
  "Clone with HTTPS": "Clone with HTTPS",
  "Clone with SSH": "Clone with SSH",
  "Clone command": "Clone command",
  "jsDelivr CDN": "jsDelivr CDN",
  "User agent": "User agent",
  "Paste a User-Agent header": "Paste a User-Agent header",
  "Use this browser": "Use this browser",
  Samples: "Samples",
  Browser: "Browser",
  Engine: "Engine",
  "Operating system": "Operating system",
  Device: "Device",
  "Device type": "Device type",
  Vendor: "Vendor",
  Model: "Model",
  Desktop: "Desktop",
  Mobile: "Mobile",
  Tablet: "Tablet",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Unknown",
  "Bot or script": "Bot or script",
  "Likely a person's browser": "Likely a person's browser",
  "Unnamed crawler": "Unnamed crawler",
  "Client hints": "Client hints",
  Brands: "Brands",
  Platform: "Platform",
  "Platform version": "Platform version",
  Architecture: "Architecture",
  Bitness: "Bitness",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "Client hints describe this browser only and come from the browser itself, not from the text above.",
  "This browser does not provide User-Agent Client Hints.":
    "This browser does not provide User-Agent Client Hints.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "Bot detection matches known crawler names and common keywords, so treat it as a hint.",
});
