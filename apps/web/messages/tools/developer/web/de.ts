import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "Berechtigungen",
  Owner: "Eigentümer",
  Group: "Gruppe",
  Others: "Andere",
  Read: "Lesen",
  Write: "Schreiben",
  Execute: "Ausführen",
  "Special bits": "Spezialbits",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Oktal",
  Symbolic: "Symbolisch",
  "Not a valid mode.": "Kein gültiger Modus.",
  Command: "Befehl",
  "File or folder": "Datei oder Ordner",
  "Apply to folder contents (-R)": "Auf Ordnerinhalt anwenden (-R)",
  "Octal command": "Oktaler Befehl",
  "Symbolic command": "Symbolischer Befehl",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Eigentümer liest und schreibt, alle anderen lesen. Typisch für Dateien.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Eigentümer hat vollen Zugriff, alle anderen lesen und führen aus. Typisch für Programme und Ordner.",
  "Only the owner reads and writes. For private files.":
    "Nur der Eigentümer liest und schreibt. Für private Dateien.",
  "Only the owner has access. For private folders and scripts.":
    "Nur der Eigentümer hat Zugriff. Für private Ordner und Skripte.",
  "Only the owner can read. For keys and secrets.":
    "Nur der Eigentümer darf lesen. Für Schlüssel und Geheimnisse.",
  "Owner and group read and write; others read. For shared project files.":
    "Eigentümer und Gruppe lesen und schreiben, andere lesen. Für gemeinsame Projektdateien.",
  "Everyone can read, write, and run. Avoid this.":
    "Alle dürfen lesen, schreiben und ausführen. Vermeiden.",
  "Anyone on the system can change this file.": "Jeder im System kann diese Datei ändern.",
  Umask: "Umask",
  "New files": "Neue Dateien",
  "New folders": "Neue Ordner",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "Die Umask entfernt Berechtigungen von den Standardwerten: 666 für Dateien und 777 für Ordner.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid führt ein Programm als dessen Eigentümer aus, Setgid als dessen Gruppe, und das Sticky-Bit lässt in einem gemeinsamen Ordner nur Eigentümer Dateien löschen.",
  Editor: "Editor",
  Run: "Ausführen",
  "Auto-run": "Automatisch ausführen",
  Template: "Vorlage",
  Blank: "Leer",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Konsole",
  "No console output yet.": "Noch keine Konsolenausgabe.",
  "Preview of your code": "Vorschau deines Codes",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Ausführen aktualisiert die Vorschau; mit automatischer Ausführung geschieht das kurz nachdem du aufhörst zu tippen.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "Der Code läuft in einem isolierten Rahmen ohne Zugriff auf das Netzwerk, diese Seite oder deine Daten.",
  Code: "Code",
  "Paste or type code": "Code einfügen oder eingeben",
  Language: "Sprache",
  "Auto-detect": "Automatisch erkennen",
  "Auto-detect ({language})": "Automatisch erkennen ({language})",
  Theme: "Design",
  Daylight: "Tageslicht",
  Paper: "Papier",
  Midnight: "Mitternacht",
  Ocean: "Ozean",
  Ember: "Glut",
  Forest: "Wald",
  "Font size": "Schriftgröße",
  "Line numbers": "Zeilennummern",
  "Window controls": "Fenstersteuerung",
  Title: "Titel",
  Optional: "Optional",
  Layout: "Layout",
  "Fixed width": "Feste Breite",
  Gradient: "Verlauf",
  "Solid color": "Volltonfarbe",
  Transparent: "Transparent",
  Colors: "Farben",
  Sunset: "Sonnenuntergang",
  Grape: "Traube",
  Mint: "Minze",
  Peach: "Pfirsich",
  Slate: "Schiefer",
  "Download PNG": "PNG laden",
  "Download SVG": "SVG laden",
  "Copy image": "Bild kopieren",
  "Could not copy the image.": "Das Bild konnte nicht kopiert werden.",
  "Image of the code": "Bild des Codes",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "Das PNG wird in doppelter Größe gezeichnet, damit der Text scharf bleibt. Der Code wird nur gezeichnet, nie ausgeführt.",
  Search: "Suchen",
  Cancel: "Abbrechen",
  "Clear text": "Text löschen",
  Section: "Bereich",
  "Status codes": "Statuscodes",
  Headers: "Header",
  "MIME types": "MIME-Typen",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Anfrage",
  Response: "Antwort",
  Caching: "Caching",
  Security: "Sicherheit",
  CORS: "CORS",
  Retryable: "Wiederholbar",
  "Cacheable by default": "Standardmäßig cachebar",
  Example: "Beispiel",
  Extension: "Endung",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Entfernen",
  "No results for “{query}”.": "Keine Ergebnisse für „{query}“.",
  "Showing the first {count} matches. Search to narrow the list.":
    "Die ersten {count} Treffer werden angezeigt. Suche, um die Liste einzugrenzen.",
  Informational: "Information",
  Success: "Erfolg",
  Redirection: "Umleitung",
  "Client error": "Clientfehler",
  "Server error": "Serverfehler",
  "The server received the request headers and the client may send the body.":
    "Der Server hat die Header erhalten, und der Client darf den Body senden.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "Der Server wechselt zum vom Client gewünschten Protokoll, etwa WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV: Der Server hat die Anfrage angenommen, aber noch nicht abgeschlossen.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "Vorläufige Header, etwa Preload-Links, die vor der endgültigen Antwort gesendet werden.",
  "The request succeeded and the body holds the result.":
    "Die Anfrage war erfolgreich, und der Body enthält das Ergebnis.",
  "A new resource was created, usually at the URL in the Location header.":
    "Eine neue Ressource wurde erstellt, meist unter der URL im Location-Header.",
  "The request was queued for processing that has not finished.":
    "Die Anfrage wurde zur Verarbeitung eingereiht, die noch nicht abgeschlossen ist.",
  "A proxy modified the origin server's successful response.":
    "Ein Proxy hat die erfolgreiche Antwort des Ursprungsservers verändert.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "Die Anfrage war erfolgreich und es gibt keinen Body, üblich nach Änderungen oder Löschungen.",
  "The request succeeded and the client should reset the form or view.":
    "Die Anfrage war erfolgreich, und der Client soll das Formular oder die Ansicht zurücksetzen.",
  "The body holds only the byte ranges the Range header asked for.":
    "Der Body enthält nur die im Range-Header angefragten Bytebereiche.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV: Der Body meldet für mehrere Ressourcen jeweils einen eigenen Status.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV: Mitglieder dieser Bindung wurden bereits weiter oben in der Antwort aufgeführt.",
  "The response is the result of instance manipulations, such as a delta update.":
    "Die Antwort ist das Ergebnis von Instanzmanipulationen, etwa einem Delta-Update.",
  "Several representations are available and the client may choose one.":
    "Mehrere Darstellungen sind verfügbar, und der Client kann eine wählen.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "Die Ressource hat eine neue dauerhafte URL; Clients dürfen POST zu GET ändern.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "Die Ressource liegt vorübergehend unter einer anderen URL; Clients dürfen POST zu GET ändern.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Das Ergebnis per GET von einer anderen URL abrufen, meist nach einem Formular-POST.",
  "The cached copy is still valid, so no body is sent.":
    "Die zwischengespeicherte Kopie ist noch gültig, daher wird kein Body gesendet.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Veraltet: Auf die Ressource musste über einen Proxy zugegriffen werden.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "Die Ressource liegt vorübergehend unter einer anderen URL; Methode und Body unverändert wiederholen.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "Die Ressource hat eine neue dauerhafte URL; Methode und Body unverändert wiederholen.",
  "The request is malformed, such as invalid syntax or parameters.":
    "Die Anfrage ist fehlerhaft, etwa durch ungültige Syntax oder Parameter.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "Die Authentifizierung fehlt oder ist ungültig; siehe den WWW-Authenticate-Header.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Für Zahlungsabläufe reserviert; manche APIs nutzen ihn für Abrechnungslimits.",
  "The server understood the request but refuses it, even with credentials.":
    "Der Server hat die Anfrage verstanden, lehnt sie aber ab, auch mit Anmeldedaten.",
  "Nothing exists at this URL, or the server hides that it does.":
    "Unter dieser URL gibt es nichts, oder der Server verbirgt, dass es etwas gibt.",
  "The resource does not support this method; the Allow header lists those it does.":
    "Die Ressource unterstützt diese Methode nicht; der Allow-Header nennt die unterstützten.",
  "No representation matches the request's Accept headers.":
    "Keine Darstellung passt zu den Accept-Headern der Anfrage.",
  "The client must authenticate with the proxy first.":
    "Der Client muss sich zuerst beim Proxy authentifizieren.",
  "The server gave up waiting for the client to finish sending the request.":
    "Der Server hat es aufgegeben, auf das Ende der Anfrage zu warten.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "Die Anfrage steht im Konflikt mit dem aktuellen Zustand der Ressource, etwa ein Bearbeitungskonflikt.",
  "The resource was removed on purpose and will not come back.":
    "Die Ressource wurde absichtlich entfernt und kommt nicht zurück.",
  "The request needs a Content-Length header.": "Die Anfrage benötigt einen Content-Length-Header.",
  "A conditional header such as If-Match did not hold.":
    "Ein bedingter Header wie If-Match traf nicht zu.",
  "The request body is larger than the server accepts.":
    "Der Anfrage-Body ist größer, als der Server akzeptiert.",
  "The URL is longer than the server will process.":
    "Die URL ist länger, als der Server verarbeitet.",
  "The server does not accept the body's Content-Type.":
    "Der Server akzeptiert den Content-Type des Bodys nicht.",
  "The requested byte range lies outside the resource.":
    "Der angefragte Bytebereich liegt außerhalb der Ressource.",
  "The server cannot meet the request's Expect header.":
    "Der Server kann den Expect-Header der Anfrage nicht erfüllen.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "Ein Aprilscherz-Code, mit dem manche Server Anfragen spielerisch ablehnen.",
  "The request reached a server that cannot answer for this host.":
    "Die Anfrage erreichte einen Server, der für diesen Host nicht antworten kann.",
  "The body is well-formed but fails validation.":
    "Der Body ist wohlgeformt, besteht aber die Validierung nicht.",
  "WebDAV: the resource is locked.": "WebDAV: Die Ressource ist gesperrt.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV: Die Anfrage schlug fehl, weil eine frühere Anfrage fehlschlug.",
  "The server will not process a request that might be replayed from TLS early data.":
    "Der Server verarbeitet keine Anfrage, die aus TLS-Early-Data wiederholt werden könnte.",
  "The client must switch to another protocol named in the Upgrade header.":
    "Der Client muss zu einem im Upgrade-Header genannten Protokoll wechseln.",
  "The server requires a conditional request to prevent lost updates.":
    "Der Server verlangt eine bedingte Anfrage, um verlorene Aktualisierungen zu verhindern.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "Der Client hat ein Ratenlimit erreicht; so lange warten, wie Retry-After angibt.",
  "The headers, or a single header, are too large.":
    "Die Header oder ein einzelner Header sind zu groß.",
  "The resource is blocked for legal reasons, such as a court order.":
    "Die Ressource ist aus rechtlichen Gründen gesperrt, etwa durch eine gerichtliche Anordnung.",
  "An unexpected error occurred on the server.":
    "Auf dem Server ist ein unerwarteter Fehler aufgetreten.",
  "The server does not support the functionality the request needs.":
    "Der Server unterstützt die von der Anfrage benötigte Funktion nicht.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "Ein Gateway oder Proxy erhielt eine ungültige Antwort vom Upstream-Server.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "Der Server ist überlastet oder in Wartung; Retry-After kann die Dauer angeben.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "Ein Gateway oder Proxy erhielt nicht rechtzeitig eine Antwort vom Upstream-Server.",
  "The server does not support the request's HTTP version.":
    "Der Server unterstützt die HTTP-Version der Anfrage nicht.",
  "The server's content negotiation is misconfigured.":
    "Die Inhaltsaushandlung des Servers ist falsch konfiguriert.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV: Der Server kann nicht speichern, was die Anfrage benötigt.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV: Der Server hat bei der Verarbeitung eine Endlosschleife gefunden.",
  "The request needs further extensions to be fulfilled.":
    "Die Anfrage benötigt weitere Erweiterungen, um erfüllt zu werden.",
  "The client must sign in to the network first, as on a captive portal.":
    "Der Client muss sich zuerst im Netzwerk anmelden, etwa bei einem Captive Portal.",
  "Media types the client can handle, in order of preference.":
    "Medientypen, die der Client verarbeiten kann, nach Präferenz geordnet.",
  "Compression formats the client understands.": "Komprimierungsformate, die der Client versteht.",
  "Languages the user prefers for the response.":
    "Sprachen, die der Nutzer für die Antwort bevorzugt.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Anmeldedaten, die den Client authentifizieren, etwa ein Bearer-Token.",
  "The media type of the body, in requests and responses.":
    "Der Medientyp des Bodys, in Anfragen und Antworten.",
  "The size of the body in bytes.": "Die Größe des Bodys in Bytes.",
  "Cookies the browser stored for this site.":
    "Cookies, die der Browser für diese Website gespeichert hat.",
  "The host and port the request is for; required in HTTP/1.1.":
    "Host und Port, für die die Anfrage bestimmt ist; in HTTP/1.1 Pflicht.",
  "Makes the request conditional on the ETag having changed.":
    "Macht die Anfrage davon abhängig, dass sich das ETag geändert hat.",
  "Makes the request conditional on the resource changing after a date.":
    "Macht die Anfrage davon abhängig, dass sich die Ressource nach einem Datum geändert hat.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "Schema, Host und Port, die eine Cross-Origin- oder POST-Anfrage ausgelöst haben.",
  "The address of the page that linked to or requested the resource.":
    "Die Adresse der Seite, die auf die Ressource verlinkt oder sie angefragt hat.",
  "Identifies the client software making the request.":
    "Identifiziert die Client-Software, die die Anfrage stellt.",
  "Asks for only part of the resource, by byte range.":
    "Fordert nur einen Teil der Ressource an, nach Bytebereich.",
  "Tells the server whether the request came from the same site or another one.":
    "Sagt dem Server, ob die Anfrage von derselben oder einer anderen Website kam.",
  "The client IP addresses a request passed through proxies for.":
    "Die Client-IP-Adressen, für die eine Anfrage Proxys durchlaufen hat.",
  "The compression applied to the body.": "Die auf den Body angewendete Komprimierung.",
  "Whether to show the body inline or download it, and its file name.":
    "Ob der Body angezeigt oder heruntergeladen wird, und sein Dateiname.",
  "Where to go next after a redirect or a 201 Created.":
    "Wohin es nach einer Umleitung oder einem 201 Created weitergeht.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Speichert ein Cookie im Browser, mit Geltungsbereich und Lebensdauer.",
  "How long to wait before trying again, in seconds or as a date.":
    "Wie lange vor einem erneuten Versuch zu warten ist, in Sekunden oder als Datum.",
  "How to authenticate, sent with 401 responses.":
    "Wie authentifiziert wird; wird mit 401-Antworten gesendet.",
  "The methods the resource supports.": "Die Methoden, die die Ressource unterstützt.",
  "Which part of the resource a partial response holds.":
    "Welchen Teil der Ressource eine Teilantwort enthält.",
  "Related resources, such as preload hints or pagination links.":
    "Verwandte Ressourcen, etwa Preload-Hinweise oder Paginierungslinks.",
  "The software that handled the request.": "Die Software, die die Anfrage bearbeitet hat.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Caching-Regeln, etwa wie lange eine Antwort frisch bleibt und wer sie speichern darf.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "Eine Kennung für diese Version der Ressource, zum Revalidieren von Caches.",
  "When the resource last changed, used to revalidate caches.":
    "Wann sich die Ressource zuletzt geändert hat, zum Revalidieren von Caches.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "Ein Datum, nach dem die Antwort veraltet ist; Cache-Control max-age hat Vorrang.",
  "How many seconds the response has been in a shared cache.":
    "Wie viele Sekunden die Antwort schon in einem gemeinsamen Cache liegt.",
  "Request headers that change the response, so caches keep separate copies.":
    "Anfrage-Header, die die Antwort verändern, damit Caches getrennte Kopien halten.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Weist Browser an, für diesen Host eine Zeit lang nur HTTPS zu verwenden.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Beschränkt, woher Skripte, Styles, Frames und andere Ressourcen geladen werden dürfen.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Verhindert, dass Browser einen anderen als den angegebenen Inhaltstyp erraten.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Steuert, ob andere Websites die Seite in einem Frame zeigen dürfen; CSP frame-ancestors ersetzt ihn.",
  "How much of the current URL to send in the Referer header.":
    "Wie viel der aktuellen URL im Referer-Header gesendet wird.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Schaltet Browserfunktionen wie Kamera oder Standort ein oder aus.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Isoliert das Fenster der Seite von Cross-Origin-Seiten, die sie öffnet oder von denen sie geöffnet wird.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Verlangt, dass eingebettete Ressourcen das Laden erlauben, und ermöglicht so Cross-Origin-Isolation.",
  "Limits which sites may embed this resource.":
    "Beschränkt, welche Websites diese Ressource einbetten dürfen.",
  "Which origin may read the response, or * for any.":
    "Welcher Ursprung die Antwort lesen darf, oder * für alle.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Für die eigentliche Anfrage erlaubte Methoden, in Preflight-Antworten gesendet.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "Für die eigentliche Anfrage erlaubte Header, in Preflight-Antworten gesendet.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Ob die Antwort gelesen werden darf, wenn die Anfrage Cookies oder Anmeldedaten enthält.",
  "Response headers that scripts may read beyond the safe defaults.":
    "Antwort-Header, die Skripte über die sicheren Standardwerte hinaus lesen dürfen.",
  "How many seconds a preflight result may be cached.":
    "Wie viele Sekunden ein Preflight-Ergebnis zwischengespeichert werden darf.",
  "Sent in a preflight to say which method the actual request will use.":
    "Wird im Preflight gesendet und nennt die Methode der eigentlichen Anfrage.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Wird im Preflight gesendet und listet die Header der eigentlichen Anfrage.",
  Null: "Null",
  "Start of Heading": "Kopfanfang",
  "Start of Text": "Textanfang",
  "End of Text": "Textende",
  "End of Transmission": "Übertragungsende",
  Enquiry: "Anfrage",
  Acknowledge: "Bestätigung",
  Bell: "Klingel",
  Backspace: "Rücktaste",
  "Horizontal Tab": "Horizontaler Tabulator",
  "Line Feed": "Zeilenvorschub",
  "Vertical Tab": "Vertikaler Tabulator",
  "Form Feed": "Seitenvorschub",
  "Carriage Return": "Wagenrücklauf",
  "Shift Out": "Umschaltung aus",
  "Shift In": "Umschaltung ein",
  "Data Link Escape": "Datenverbindungs-Escape",
  "Device Control 1 (XON)": "Gerätesteuerung 1 (XON)",
  "Device Control 2": "Gerätesteuerung 2",
  "Device Control 3 (XOFF)": "Gerätesteuerung 3 (XOFF)",
  "Device Control 4": "Gerätesteuerung 4",
  "Negative Acknowledge": "Negative Bestätigung",
  "Synchronous Idle": "Synchroner Leerlauf",
  "End of Transmission Block": "Ende des Übertragungsblocks",
  "End of Medium": "Ende des Mediums",
  Substitute: "Ersatz",
  Escape: "Escape",
  "File Separator": "Dateitrenner",
  "Group Separator": "Gruppentrenner",
  "Record Separator": "Datensatztrenner",
  "Unit Separator": "Einheitentrenner",
  "Set up": "Einrichten",
  "Stage and commit": "Vormerken und committen",
  Branches: "Branches",
  Remotes: "Remotes",
  History: "Verlauf",
  "Stash and tags": "Stash und Tags",
  Undo: "Rückgängig machen",
  "Create a new repository in the current folder.":
    "Erstellt ein neues Repository im aktuellen Ordner.",
  "Copy a remote repository to your machine.":
    "Kopiert ein entferntes Repository auf deinen Rechner.",
  "Set the name recorded in your commits.": "Legt den Namen fest, der in deinen Commits steht.",
  "Set the email recorded in your commits.": "Legt die E-Mail fest, die in deinen Commits steht.",
  "Show changed, staged, and untracked files.":
    "Zeigt geänderte, vorgemerkte und nicht verfolgte Dateien.",
  "Stage a file's changes for the next commit.":
    "Merkt die Änderungen einer Datei für den nächsten Commit vor.",
  "Choose which changes to stage, piece by piece.":
    "Wählt Stück für Stück, welche Änderungen vorgemerkt werden.",
  "Record the staged changes with a message.":
    "Speichert die vorgemerkten Änderungen mit einer Nachricht.",
  "Show changes that are not staged yet.": "Zeigt Änderungen, die noch nicht vorgemerkt sind.",
  "Show changes that are staged for the next commit.":
    "Zeigt Änderungen, die für den nächsten Commit vorgemerkt sind.",
  "Stop tracking a file but keep it on disk.":
    "Beendet die Verfolgung einer Datei, behält sie aber auf der Festplatte.",
  "List local branches.": "Listet lokale Branches auf.",
  "Create a branch and switch to it.": "Erstellt einen Branch und wechselt zu ihm.",
  "Switch to an existing branch.": "Wechselt zu einem vorhandenen Branch.",
  "Merge another branch into the current one.":
    "Führt einen anderen Branch in den aktuellen zusammen.",
  "Replay your commits on top of another branch.":
    "Spielt deine Commits auf einem anderen Branch neu ab.",
  "Apply one commit from elsewhere to the current branch.":
    "Übernimmt einen einzelnen Commit von anderswo in den aktuellen Branch.",
  "Delete a branch that has been merged.": "Löscht einen bereits zusammengeführten Branch.",
  "List remotes and their URLs.": "Listet Remotes und ihre URLs auf.",
  "Download new commits and branches without changing your work.":
    "Lädt neue Commits und Branches herunter, ohne deine Arbeit zu ändern.",
  "Fetch the remote branch and integrate it into the current one.":
    "Holt den entfernten Branch und integriert ihn in den aktuellen.",
  "Publish a branch and track it.": "Veröffentlicht einen Branch und verfolgt ihn.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Überschreibt den entfernten Branch nur, wenn niemand sonst dorthin gepusht hat.",
  "Delete a branch on the remote.": "Löscht einen Branch auf dem Remote.",
  "Show history as a compact graph.": "Zeigt den Verlauf als kompakten Graphen.",
  "Show a commit's message and changes.": "Zeigt Nachricht und Änderungen eines Commits.",
  "Show who last changed each line of a file.":
    "Zeigt, wer jede Zeile einer Datei zuletzt geändert hat.",
  "List every position HEAD has been at, including lost commits.":
    "Listet jede Position auf, an der HEAD war, auch verlorene Commits.",
  "Search history for the commit that introduced a bug.":
    "Durchsucht den Verlauf nach dem Commit, der einen Fehler eingeführt hat.",
  "Set aside uncommitted changes and clean the working tree.":
    "Legt nicht committete Änderungen beiseite und bereinigt das Arbeitsverzeichnis.",
  "Reapply the most recent stash and remove it.":
    "Wendet den neuesten Stash wieder an und entfernt ihn.",
  "List saved stashes.": "Listet gespeicherte Stashes auf.",
  "Tag the current commit.": "Taggt den aktuellen Commit.",
  "Publish all local tags.": "Veröffentlicht alle lokalen Tags.",
  "Discard unstaged changes to a file.": "Verwirft nicht vorgemerkte Änderungen an einer Datei.",
  "Unstage a file but keep its changes.":
    "Nimmt eine Datei aus der Vormerkung, behält aber ihre Änderungen.",
  "Bring back a file as it was in an earlier commit.":
    "Stellt eine Datei so wieder her, wie sie in einem früheren Commit war.",
  "Add forgotten staged changes to the last commit.":
    "Fügt vergessene vorgemerkte Änderungen zum letzten Commit hinzu.",
  "Rewrite the last commit's message.": "Ändert die Nachricht des letzten Commits.",
  "Undo the last commit and keep its changes staged.":
    "Macht den letzten Commit rückgängig und behält seine Änderungen vorgemerkt.",
  "Throw away the last commit and its changes.": "Verwirft den letzten Commit samt Änderungen.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Erstellt einen neuen Commit, der einen früheren rückgängig macht; sicher für gemeinsame Branches.",
  "Undo a merge or rebase that just finished.":
    "Macht ein gerade abgeschlossenes Merge oder Rebase rückgängig.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Kehrt mithilfe des Reflogs dorthin zurück, wo HEAD vor der letzten Änderung war.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Stellt einen gelöschten Branch aus einem im Reflog gefundenen Commit wieder her.",
  "Delete untracked files and folders.": "Löscht nicht verfolgte Dateien und Ordner.",
  Commit: "Commit",
  Branch: "Branch",
  Templates: "Vorlagen",
  "Custom lines": "Eigene Zeilen",
  "One pattern per line": "Ein Muster pro Zeile",
  "Duplicate patterns are removed, keeping the first one.":
    "Doppelte Muster werden entfernt; das erste bleibt erhalten.",
  "Choose templates or add your own lines.": "Wähle Vorlagen oder füge eigene Zeilen hinzu.",
  "Commit type": "Commit-Typ",
  "Short description": "Kurzbeschreibung",
  "add login form": "add login form",
  Body: "Body",
  "Explain what changed and why.": "Erkläre, was sich geändert hat und warum.",
  "Breaking change": "Breaking Change",
  "What breaks and how to migrate": "Was bricht und wie migriert wird",
  Issues: "Issues",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Commit-Nachricht",
  "Header: {count} of 72 characters": "Kopfzeile: {count} von 72 Zeichen",
  "Looks good.": "Sieht gut aus.",
  "Add a short description.": "Füge eine Kurzbeschreibung hinzu.",
  "Keep the header under 72 characters.": "Halte die Kopfzeile unter 72 Zeichen.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Verwende den Imperativ, etwa „add“ statt „added“ oder „adds“.",
  "Start the description with a lowercase letter.":
    "Beginne die Beschreibung mit einem Kleinbuchstaben.",
  "Leave out the period at the end of the description.":
    "Lass den Punkt am Ende der Beschreibung weg.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "Verwende im Scope nur Buchstaben, Ziffern, Punkte, Schrägstriche, Bindestriche und Unterstriche.",
  "A new feature": "Eine neue Funktion",
  "A bug fix": "Eine Fehlerbehebung",
  "Documentation only": "Nur Dokumentation",
  "Formatting that does not change behavior": "Formatierung ohne Verhaltensänderung",
  "A code change that is neither a fix nor a feature":
    "Eine Codeänderung, die weder Fehler behebt noch Funktionen hinzufügt",
  "A performance improvement": "Eine Leistungsverbesserung",
  "Adding or fixing tests": "Tests hinzufügen oder korrigieren",
  "Build system or dependencies": "Build-System oder Abhängigkeiten",
  "Continuous integration": "Continuous Integration",
  "Maintenance that does not touch source or tests":
    "Wartung, die weder Quellcode noch Tests betrifft",
  "Reverts an earlier commit": "Macht einen früheren Commit rückgängig",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Beschreibung",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Bindestrich",
  Underscore: "Unterstrich",
  "Maximum length": "Maximale Länge",
  "Branch name": "Branch-Name",
  "Import cURL": "cURL importieren",
  "Paste a cURL command": "cURL-Befehl einfügen",
  Import: "Importieren",
  "This cURL command could not be read: {error}":
    "Dieser cURL-Befehl konnte nicht gelesen werden: {error}",
  "Imported the cURL command.": "Der cURL-Befehl wurde importiert.",
  Method: "Methode",
  Send: "Senden",
  "Sending…": "Wird gesendet …",
  Params: "Parameter",
  Auth: "Auth",
  Value: "Wert",
  Enabled: "Aktiviert",
  "Add parameter": "Parameter hinzufügen",
  "Add header": "Header hinzufügen",
  "Add field": "Feld hinzufügen",
  "Query parameters": "Query-Parameter",
  "Request headers": "Anfrage-Header",
  Authentication: "Authentifizierung",
  Basic: "Basic",
  "Bearer token": "Bearer-Token",
  Username: "Benutzername",
  Password: "Passwort",
  "Body type": "Body-Typ",
  JSON: "JSON",
  "Form URL-encoded": "Formular (URL-codiert)",
  "Multipart form": "Multipart-Formular",
  "Raw text": "Rohtext",
  "Form fields": "Formularfelder",
  "This is not valid JSON; it will be sent as written.":
    "Das ist kein gültiges JSON; es wird so gesendet, wie es geschrieben ist.",
  "Set the Content-Type header for raw bodies.": "Setze den Content-Type-Header für Roh-Bodys.",
  Status: "Status",
  Time: "Zeit",
  Pretty: "Formatiert",
  Raw: "Roh",
  "Redirected to {url}": "Umgeleitet zu {url}",
  "The response is longer than shown; only the first part is displayed.":
    "Die Antwort ist länger als angezeigt; nur der erste Teil ist zu sehen.",
  "This response is binary and cannot be shown as text.":
    "Diese Antwort ist binär und kann nicht als Text angezeigt werden.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "Die Anfrage ist fehlgeschlagen. Der Server erlaubt möglicherweise keine Anfragen anderer Websites (CORS) oder war nicht erreichbar.",
  "The request timed out or was canceled.":
    "Die Anfrage hat das Zeitlimit überschritten oder wurde abgebrochen.",
  "Enter a URL that starts with http:// or https://.":
    "Gib eine URL ein, die mit http:// oder https:// beginnt.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Senden stellt die Anfrage direkt von deinem Browser an diesen Server, ohne Cookies. Sonst verlässt nichts dein Gerät.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "Browser können nur Antworten von Servern lesen, die Cross-Origin-Anfragen (CORS) erlauben. Wenn Senden fehlschlägt, kopiere den Code und führe ihn außerhalb des Browsers aus.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "Browser ignorieren beim Senden von einer Webseite einige Header, etwa Cookie, Host und User-Agent.",
  Subnet: "Subnetz",
  Range: "Bereich",
  IPv6: "IPv6",
  Convert: "Umrechnen",
  "Address and prefix": "Adresse und Präfix",
  "Prefix length": "Präfixlänge",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Gib eine IPv4-Adresse mit Präfix oder Netzmaske ein, etwa 192.168.1.10/24.",
  Network: "Netzwerk",
  Netmask: "Netzmaske",
  "Wildcard mask": "Wildcard-Maske",
  Broadcast: "Broadcast",
  "First usable host": "Erster nutzbarer Host",
  "Last usable host": "Letzter nutzbarer Host",
  "Usable hosts": "Nutzbare Hosts",
  "Total addresses": "Adressen insgesamt",
  "Netmask in binary": "Netzmaske binär",
  "Address in binary": "Adresse binär",
  Class: "Klasse",
  "Address type": "Adresstyp",
  "Network to split": "Aufzuteilendes Netzwerk",
  "Split by": "Aufteilen nach",
  "Number of subnets": "Anzahl der Subnetze",
  "Hosts per subnet": "Hosts pro Subnetz",
  Count: "Anzahl",
  "{count} subnets of /{prefix}": "{count} Subnetze mit /{prefix}",
  "Showing the first {count}.": "Die ersten {count} werden angezeigt.",
  "The new prefix must be between the network's prefix and /32.":
    "Das neue Präfix muss zwischen dem Präfix des Netzwerks und /32 liegen.",
  "First address": "Erste Adresse",
  "Last address": "Letzte Adresse",
  "Enter two IPv4 addresses with the first not after the last.":
    "Gib zwei IPv4-Adressen ein, wobei die erste nicht nach der letzten liegt.",
  "{count} CIDR blocks cover this range.": "{count} CIDR-Blöcke decken diesen Bereich ab.",
  "CIDR blocks": "CIDR-Blöcke",
  "IPv6 address and prefix": "IPv6-Adresse und Präfix",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Gib eine IPv6-Adresse ein, optional mit Präfix wie /64.",
  Compressed: "Komprimiert",
  Expanded: "Ausgeschrieben",
  "First address in prefix": "Erste Adresse im Präfix",
  "Last address in prefix": "Letzte Adresse im Präfix",
  "Addresses in prefix": "Adressen im Präfix",
  "Embedded IPv4": "Eingebettete IPv4",
  "Reverse DNS name": "Reverse-DNS-Name",
  "As an integer": "Als Ganzzahl",
  "IPv4 address in any format": "IPv4-Adresse in beliebigem Format",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Gib eine IPv4-Adresse als Dezimalpunktschreibweise, Ganzzahl, hexadezimal, binär, oktal oder IPv4-gemappte IPv6 ein.",
  "Dotted decimal": "Dezimal mit Punkten",
  Integer: "Ganzzahl",
  "Dotted hexadecimal": "Hexadezimal mit Punkten",
  "Dotted octal": "Oktal mit Punkten",
  "IPv4-mapped IPv6": "IPv4-gemappte IPv6",
  "IPv4-mapped IPv6 (hex)": "IPv4-gemappte IPv6 (hex)",
  Public: "Öffentlich",
  Private: "Privat",
  "Shared address space (CGNAT)": "Gemeinsamer Adressraum (CGNAT)",
  Loopback: "Loopback",
  "Link-local": "Link-local",
  Documentation: "Dokumentation",
  Benchmarking: "Benchmarking",
  Multicast: "Multicast",
  Reserved: "Reserviert",
  "This network": "Dieses Netzwerk",
  Unspecified: "Unspezifiziert",
  "IPv4-mapped": "IPv4-gemappt",
  "IPv4/IPv6 translation (NAT64)": "IPv4/IPv6-Übersetzung (NAT64)",
  Discard: "Verwerfen",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Unique Local (ULA)",
  "Site-local (deprecated)": "Site-local (veraltet)",
  "Global unicast": "Globaler Unicast",
  Yes: "Ja",
  No: "Nein",
  "Keyboard capture area": "Tastatur-Erfassungsbereich",
  "Click here, then press keys.": "Hier klicken und dann Tasten drücken.",
  "Press any key": "Drücke eine beliebige Taste",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab verlässt den Bereich. Manche Browser- und Systemkürzel lassen sich nicht erfassen.",
  "Last event": "Letztes Ereignis",
  Key: "Taste",
  Location: "Position",
  Standard: "Standard",
  Left: "Links",
  Right: "Rechts",
  Numpad: "Ziffernblock",
  Modifiers: "Modifikatoren",
  Repeat: "Wiederholung",
  Composing: "Komposition",
  Shortcut: "Tastenkürzel",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode und which sind veraltet; verwende in neuem Code key und code.",
  Keyboard: "Tastatur",
  "Keys pressed so far: {count}": "Bisher gedrückte Tasten: {count}",
  "Event log": "Ereignisprotokoll",
  "No events yet.": "Noch keine Ereignisse.",
  "Base {base}": "Basis {base}",
  "Custom base": "Eigene Basis",
  "Group digits": "Ziffern gruppieren",
  "Uppercase letters": "Großbuchstaben",
  "Not a valid number in base {base}.": "Keine gültige Zahl zur Basis {base}.",
  "Two's complement": "Zweierkomplement",
  "Bit width": "Bitbreite",
  "{bits} bits": "{bits} Bit",
  Signed: "Vorzeichenbehaftet",
  Unsigned: "Vorzeichenlos",
  "Does not fit in {bits} bits.": "Passt nicht in {bits} Bit.",
  "Text as bytes": "Text als Bytes",
  "Bit length": "Bitlänge",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Gib in ein beliebiges Feld eine Zahl ein; die anderen werden beim Tippen aktualisiert. Zahlen beliebiger Größe werden unterstützt.",
  "Not a valid semantic version.": "Keine gültige semantische Version.",
  Major: "Major",
  Minor: "Minor",
  Patch: "Patch",
  Prerelease: "Vorabversion",
  "Build metadata": "Build-Metadaten",
  "Loose parsing": "Toleranter Modus",
  "Include prereleases in ranges": "Vorabversionen in Bereiche einbeziehen",
  "Next versions": "Nächste Versionen",
  "Prerelease identifier": "Vorabversions-Kennung",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "Vergleichen",
  "First version": "Erste Version",
  "Second version": "Zweite Version",
  "{first} is lower than {second}.": "{first} ist niedriger als {second}.",
  "{first} is higher than {second}.": "{first} ist höher als {second}.",
  "{first} equals {second}.": "{first} ist gleich {second}.",
  "They differ in: {part}.": "Sie unterscheiden sich in: {part}.",
  "npm range": "npm-Bereich",
  "Not a valid range.": "Kein gültiger Bereich.",
  Means: "Bedeutet",
  Comparators: "Vergleicher",
  "Lowest matching version": "Niedrigste passende Version",
  "any version": "beliebige Version",
  "at least {version}": "mindestens {version}",
  "greater than {version}": "größer als {version}",
  "lower than {version}": "kleiner als {version}",
  "at most {version}": "höchstens {version}",
  "exactly {version}": "genau {version}",
  "Versions to check": "Zu prüfende Versionen",
  "One version per line": "Eine Version pro Zeile",
  "Does not match": "Passt nicht",
  "Highest match: {version}": "Höchster Treffer: {version}",
  "No version matches.": "Keine Version passt.",
  Sort: "Sortieren",
  "Versions to sort": "Zu sortierende Versionen",
  Ascending: "Aufsteigend",
  Descending: "Absteigend",
  Sorted: "Sortiert",
  "Ignored lines that are not versions: {lines}":
    "Ignorierte Zeilen, die keine Versionen sind: {lines}",
  Parse: "Zerlegen",
  Build: "Erstellen",
  UTM: "UTM",
  Clean: "Bereinigen",
  GitHub: "GitHub",
  "This is not a valid URL.": "Das ist keine gültige URL.",
  Protocol: "Protokoll",
  Host: "Host",
  Hostname: "Hostname",
  "Unicode hostname": "Unicode-Hostname",
  Port: "Port",
  "Default ({port})": "Standard ({port})",
  Path: "Pfad",
  Origin: "Ursprung",
  Fragment: "Fragment",
  "Path segments": "Pfadsegmente",
  "Query parameters ({count})": "Query-Parameter ({count})",
  "No query parameters.": "Keine Query-Parameter.",
  "Base URL (optional)": "Basis-URL (optional)",
  Parameters: "Parameter",
  "Array style": "Array-Stil",
  "Repeat name (a=1&a=2)": "Name wiederholen (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Klammern (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Index (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Komma (a=1,2)",
  "Spaces as +": "Leerzeichen als +",
  "Query string": "Query-String",
  "Full URL": "Vollständige URL",
  "Website URL": "Website-URL",
  "Campaign source": "Kampagnenquelle",
  "Campaign medium": "Kampagnenmedium",
  "Campaign name": "Kampagnenname",
  "Campaign term": "Kampagnenbegriff",
  "Campaign content": "Kampagneninhalt",
  "Campaign ID": "Kampagnen-ID",
  Newsletter: "Newsletter",
  "QR code": "QR-Code",
  "Tagged URL": "Getaggte URL",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "Quelle, Medium und Kampagne sind die Felder, auf die sich Analysetools stützen.",
  "URLs to clean": "Zu bereinigende URLs",
  "One URL per line": "Eine URL pro Zeile",
  "Cleaned URLs": "Bereinigte URLs",
  "Removed {count} tracking parameters.": "{count} Tracking-Parameter entfernt.",
  "Parameters to remove": "Zu entfernende Parameter",
  "Tap a parameter to keep it.": "Tippe auf einen Parameter, um ihn zu behalten.",
  "Also remove": "Zusätzlich entfernen",
  "Names separated by commas; end with * to match a prefix.":
    "Namen durch Kommas getrennt; mit * enden, um ein Präfix zu treffen.",
  "GitHub link": "GitHub-Link",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Füge einen GitHub-Link zu einem Repository, Ordner, einer Datei, Raw-Datei oder per SSH ein.",
  Repository: "Repository",
  "Branch or ref": "Branch oder Ref",
  "Default branch": "Standard-Branch",
  "Repository page": "Repository-Seite",
  "Raw file": "Raw-Datei",
  "File page": "Dateiseite",
  "Folder page": "Ordnerseite",
  "Clone with HTTPS": "Mit HTTPS klonen",
  "Clone with SSH": "Mit SSH klonen",
  "Clone command": "Klon-Befehl",
  "jsDelivr CDN": "jsDelivr-CDN",
  "User agent": "User-Agent",
  "Paste a User-Agent header": "User-Agent-Header einfügen",
  "Use this browser": "Diesen Browser verwenden",
  Samples: "Beispiele",
  Browser: "Browser",
  Engine: "Engine",
  "Operating system": "Betriebssystem",
  Device: "Gerät",
  "Device type": "Gerätetyp",
  Vendor: "Hersteller",
  Model: "Modell",
  Desktop: "Desktop",
  Mobile: "Mobil",
  Tablet: "Tablet",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Unbekannt",
  "Bot or script": "Bot oder Skript",
  "Likely a person's browser": "Wahrscheinlich der Browser eines Menschen",
  "Unnamed crawler": "Unbenannter Crawler",
  "Client hints": "Client Hints",
  Brands: "Marken",
  Platform: "Plattform",
  "Platform version": "Plattformversion",
  Architecture: "Architektur",
  Bitness: "Bitbreite",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "Client Hints beschreiben nur diesen Browser und stammen vom Browser selbst, nicht aus dem Text oben.",
  "This browser does not provide User-Agent Client Hints.":
    "Dieser Browser stellt keine User-Agent Client Hints bereit.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "Die Bot-Erkennung prüft bekannte Crawler-Namen und gängige Schlüsselwörter; betrachte sie als Hinweis.",
};
