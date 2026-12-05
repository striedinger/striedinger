import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "Permessi",
  Owner: "Proprietario",
  Group: "Gruppo",
  Others: "Altri",
  Read: "Lettura",
  Write: "Scrittura",
  Execute: "Esecuzione",
  "Special bits": "Bit speciali",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Ottale",
  Symbolic: "Simbolico",
  "Not a valid mode.": "Modalità non valida.",
  Command: "Comando",
  "File or folder": "File o cartella",
  "Apply to folder contents (-R)": "Applica al contenuto della cartella (-R)",
  "Octal command": "Comando ottale",
  "Symbolic command": "Comando simbolico",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Il proprietario legge e scrive; gli altri leggono. Tipico per i file.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Il proprietario ha accesso completo; gli altri leggono ed eseguono. Tipico per programmi e cartelle.",
  "Only the owner reads and writes. For private files.":
    "Solo il proprietario legge e scrive. Per file privati.",
  "Only the owner has access. For private folders and scripts.":
    "Solo il proprietario ha accesso. Per cartelle e script privati.",
  "Only the owner can read. For keys and secrets.":
    "Solo il proprietario può leggere. Per chiavi e segreti.",
  "Owner and group read and write; others read. For shared project files.":
    "Proprietario e gruppo leggono e scrivono; gli altri leggono. Per file di progetto condivisi.",
  "Everyone can read, write, and run. Avoid this.":
    "Tutti possono leggere, scrivere ed eseguire. Da evitare.",
  "Anyone on the system can change this file.": "Chiunque nel sistema può modificare questo file.",
  Umask: "Umask",
  "New files": "Nuovi file",
  "New folders": "Nuove cartelle",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "La umask rimuove permessi dai valori predefiniti: 666 per i file e 777 per le cartelle.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid esegue un programma come il suo proprietario, setgid come il suo gruppo, e lo sticky bit consente solo ai proprietari di eliminare file in una cartella condivisa.",
  Editor: "Editor",
  Run: "Esegui",
  "Auto-run": "Esecuzione automatica",
  Template: "Modello",
  Blank: "Vuoto",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Console",
  "No console output yet.": "Ancora nessun output nella console.",
  "Preview of your code": "Anteprima del codice",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Esegui aggiorna l'anteprima; con l'esecuzione automatica si aggiorna poco dopo che smetti di scrivere.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "Il codice gira in un riquadro isolato che non può accedere alla rete, a questa pagina o ai tuoi dati.",
  Code: "Codice",
  "Paste or type code": "Incolla o scrivi il codice",
  Language: "Linguaggio",
  "Auto-detect": "Rilevamento automatico",
  "Auto-detect ({language})": "Rilevamento automatico ({language})",
  Theme: "Tema",
  Daylight: "Giorno",
  Paper: "Carta",
  Midnight: "Mezzanotte",
  Ocean: "Oceano",
  Ember: "Brace",
  Forest: "Foresta",
  "Font size": "Dimensione carattere",
  "Line numbers": "Numeri di riga",
  "Window controls": "Controlli finestra",
  Title: "Titolo",
  Optional: "Facoltativo",
  Layout: "Layout",
  "Fixed width": "Larghezza fissa",
  Gradient: "Sfumatura",
  "Solid color": "Tinta unita",
  Transparent: "Trasparente",
  Colors: "Colori",
  Sunset: "Tramonto",
  Grape: "Uva",
  Mint: "Menta",
  Peach: "Pesca",
  Slate: "Ardesia",
  "Download PNG": "Scarica PNG",
  "Download SVG": "Scarica SVG",
  "Copy image": "Copia immagine",
  "Could not copy the image.": "Impossibile copiare l'immagine.",
  "Image of the code": "Immagine del codice",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "Il PNG viene disegnato al doppio della dimensione mostrata per un testo nitido. Il codice viene solo disegnato, mai eseguito.",
  Search: "Cerca",
  Cancel: "Annulla",
  "Clear text": "Cancella testo",
  Section: "Sezione",
  "Status codes": "Codici di stato",
  Headers: "Intestazioni",
  "MIME types": "Tipi MIME",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Richiesta",
  Response: "Risposta",
  Caching: "Cache",
  Security: "Sicurezza",
  CORS: "CORS",
  Retryable: "Riprovabile",
  "Cacheable by default": "Memorizzabile in cache per impostazione predefinita",
  Example: "Esempio",
  Extension: "Estensione",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Canc",
  "No results for “{query}”.": "Nessun risultato per “{query}”.",
  "Showing the first {count} matches. Search to narrow the list.":
    "Vengono mostrate le prime {count} corrispondenze. Cerca per restringere l'elenco.",
  Informational: "Informativo",
  Success: "Successo",
  Redirection: "Reindirizzamento",
  "Client error": "Errore del client",
  "Server error": "Errore del server",
  "The server received the request headers and the client may send the body.":
    "Il server ha ricevuto le intestazioni e il client può inviare il corpo.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "Il server passa al protocollo richiesto dal client, come WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV: il server ha accettato la richiesta ma non l'ha ancora completata.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "Intestazioni preliminari, come i link di preload, inviate prima della risposta finale.",
  "The request succeeded and the body holds the result.":
    "La richiesta è riuscita e il corpo contiene il risultato.",
  "A new resource was created, usually at the URL in the Location header.":
    "È stata creata una nuova risorsa, di solito all'URL nell'intestazione Location.",
  "The request was queued for processing that has not finished.":
    "La richiesta è stata messa in coda per un'elaborazione non ancora terminata.",
  "A proxy modified the origin server's successful response.":
    "Un proxy ha modificato la risposta riuscita del server di origine.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "La richiesta è riuscita e non c'è corpo, comune dopo aggiornamenti o eliminazioni.",
  "The request succeeded and the client should reset the form or view.":
    "La richiesta è riuscita e il client deve reimpostare il modulo o la vista.",
  "The body holds only the byte ranges the Range header asked for.":
    "Il corpo contiene solo gli intervalli di byte richiesti dall'intestazione Range.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV: il corpo riporta uno stato distinto per ciascuna di più risorse.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV: i membri di questo binding sono già stati elencati in precedenza nella risposta.",
  "The response is the result of instance manipulations, such as a delta update.":
    "La risposta è il risultato di manipolazioni dell'istanza, come un aggiornamento delta.",
  "Several representations are available and the client may choose one.":
    "Sono disponibili più rappresentazioni e il client può sceglierne una.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "La risorsa ha un nuovo URL permanente; i client possono cambiare POST in GET.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "La risorsa è temporaneamente a un altro URL; i client possono cambiare POST in GET.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Recupera il risultato da un altro URL con GET, di solito dopo il POST di un modulo.",
  "The cached copy is still valid, so no body is sent.":
    "La copia in cache è ancora valida, quindi non viene inviato alcun corpo.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Deprecato: bisognava accedere alla risorsa tramite un proxy.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "La risorsa è temporaneamente a un altro URL; ripeti lo stesso metodo e corpo.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "La risorsa ha un nuovo URL permanente; ripeti lo stesso metodo e corpo.",
  "The request is malformed, such as invalid syntax or parameters.":
    "La richiesta è malformata, ad esempio con sintassi o parametri non validi.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "L'autenticazione manca o non è valida; vedi l'intestazione WWW-Authenticate.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Riservato ai flussi di pagamento; alcune API lo usano per i limiti di fatturazione.",
  "The server understood the request but refuses it, even with credentials.":
    "Il server ha capito la richiesta ma la rifiuta, anche con credenziali.",
  "Nothing exists at this URL, or the server hides that it does.":
    "Non esiste nulla a questo URL, oppure il server nasconde che esiste.",
  "The resource does not support this method; the Allow header lists those it does.":
    "La risorsa non supporta questo metodo; l'intestazione Allow elenca quelli supportati.",
  "No representation matches the request's Accept headers.":
    "Nessuna rappresentazione corrisponde alle intestazioni Accept della richiesta.",
  "The client must authenticate with the proxy first.":
    "Il client deve prima autenticarsi presso il proxy.",
  "The server gave up waiting for the client to finish sending the request.":
    "Il server ha smesso di attendere che il client finisse di inviare la richiesta.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "La richiesta è in conflitto con lo stato attuale della risorsa, come un conflitto di modifica.",
  "The resource was removed on purpose and will not come back.":
    "La risorsa è stata rimossa di proposito e non tornerà.",
  "The request needs a Content-Length header.":
    "La richiesta richiede un'intestazione Content-Length.",
  "A conditional header such as If-Match did not hold.":
    "Un'intestazione condizionale come If-Match non è stata soddisfatta.",
  "The request body is larger than the server accepts.":
    "Il corpo della richiesta è più grande di quanto il server accetti.",
  "The URL is longer than the server will process.":
    "L'URL è più lungo di quanto il server elabori.",
  "The server does not accept the body's Content-Type.":
    "Il server non accetta il Content-Type del corpo.",
  "The requested byte range lies outside the resource.":
    "L'intervallo di byte richiesto è fuori dalla risorsa.",
  "The server cannot meet the request's Expect header.":
    "Il server non può soddisfare l'intestazione Expect della richiesta.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "Un codice nato come pesce d'aprile che alcuni server usano per rifiutare le richieste in modo scherzoso.",
  "The request reached a server that cannot answer for this host.":
    "La richiesta è arrivata a un server che non può rispondere per questo host.",
  "The body is well-formed but fails validation.":
    "Il corpo è ben formato ma non supera la convalida.",
  "WebDAV: the resource is locked.": "WebDAV: la risorsa è bloccata.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV: la richiesta non è riuscita perché una richiesta precedente non è riuscita.",
  "The server will not process a request that might be replayed from TLS early data.":
    "Il server non elaborerà una richiesta che potrebbe essere ripetuta dagli early data TLS.",
  "The client must switch to another protocol named in the Upgrade header.":
    "Il client deve passare a un altro protocollo indicato nell'intestazione Upgrade.",
  "The server requires a conditional request to prevent lost updates.":
    "Il server richiede una richiesta condizionale per evitare aggiornamenti persi.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "Il client ha raggiunto un limite di frequenza; attendi quanto indicato da Retry-After.",
  "The headers, or a single header, are too large.":
    "Le intestazioni, o una singola intestazione, sono troppo grandi.",
  "The resource is blocked for legal reasons, such as a court order.":
    "La risorsa è bloccata per motivi legali, come un'ordinanza del tribunale.",
  "An unexpected error occurred on the server.": "Si è verificato un errore imprevisto sul server.",
  "The server does not support the functionality the request needs.":
    "Il server non supporta la funzionalità richiesta.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "Un gateway o proxy ha ricevuto una risposta non valida dal server a monte.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "Il server è sovraccarico o in manutenzione; Retry-After può indicare per quanto tempo.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "Un gateway o proxy non ha ricevuto in tempo una risposta dal server a monte.",
  "The server does not support the request's HTTP version.":
    "Il server non supporta la versione HTTP della richiesta.",
  "The server's content negotiation is misconfigured.":
    "La negoziazione dei contenuti del server è configurata male.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV: il server non può memorizzare ciò che serve alla richiesta.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV: il server ha trovato un ciclo infinito durante l'elaborazione della richiesta.",
  "The request needs further extensions to be fulfilled.":
    "La richiesta necessita di ulteriori estensioni per essere soddisfatta.",
  "The client must sign in to the network first, as on a captive portal.":
    "Il client deve prima accedere alla rete, come in un captive portal.",
  "Media types the client can handle, in order of preference.":
    "Tipi di media che il client può gestire, in ordine di preferenza.",
  "Compression formats the client understands.": "Formati di compressione che il client comprende.",
  "Languages the user prefers for the response.": "Lingue preferite dall'utente per la risposta.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Credenziali che autenticano il client, come un bearer token.",
  "The media type of the body, in requests and responses.":
    "Il tipo di media del corpo, in richieste e risposte.",
  "The size of the body in bytes.": "La dimensione del corpo in byte.",
  "Cookies the browser stored for this site.": "Cookie che il browser ha salvato per questo sito.",
  "The host and port the request is for; required in HTTP/1.1.":
    "Host e porta a cui è destinata la richiesta; obbligatorio in HTTP/1.1.",
  "Makes the request conditional on the ETag having changed.":
    "Rende la richiesta condizionata al cambiamento dell'ETag.",
  "Makes the request conditional on the resource changing after a date.":
    "Rende la richiesta condizionata al cambiamento della risorsa dopo una data.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "Schema, host e porta che hanno avviato una richiesta cross-origin o POST.",
  "The address of the page that linked to or requested the resource.":
    "L'indirizzo della pagina che ha collegato o richiesto la risorsa.",
  "Identifies the client software making the request.":
    "Identifica il software client che effettua la richiesta.",
  "Asks for only part of the resource, by byte range.":
    "Chiede solo una parte della risorsa, per intervallo di byte.",
  "Tells the server whether the request came from the same site or another one.":
    "Indica al server se la richiesta proviene dallo stesso sito o da un altro.",
  "The client IP addresses a request passed through proxies for.":
    "Gli indirizzi IP del client per cui una richiesta è passata attraverso proxy.",
  "The compression applied to the body.": "La compressione applicata al corpo.",
  "Whether to show the body inline or download it, and its file name.":
    "Se mostrare il corpo nella pagina o scaricarlo, e il nome del file.",
  "Where to go next after a redirect or a 201 Created.":
    "Dove andare dopo un reindirizzamento o un 201 Created.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Salva un cookie nel browser, con ambito e durata.",
  "How long to wait before trying again, in seconds or as a date.":
    "Quanto attendere prima di riprovare, in secondi o come data.",
  "How to authenticate, sent with 401 responses.":
    "Come autenticarsi; inviato con le risposte 401.",
  "The methods the resource supports.": "I metodi supportati dalla risorsa.",
  "Which part of the resource a partial response holds.":
    "Quale parte della risorsa contiene una risposta parziale.",
  "Related resources, such as preload hints or pagination links.":
    "Risorse correlate, come suggerimenti di preload o link di paginazione.",
  "The software that handled the request.": "Il software che ha gestito la richiesta.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Regole di cache, come per quanto tempo una risposta resta valida e chi può memorizzarla.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "Un identificatore di questa versione della risorsa, usato per riconvalidare le cache.",
  "When the resource last changed, used to revalidate caches.":
    "Quando la risorsa è cambiata l'ultima volta, usato per riconvalidare le cache.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "Una data dopo la quale la risposta è scaduta; max-age di Cache-Control ha la precedenza.",
  "How many seconds the response has been in a shared cache.":
    "Da quanti secondi la risposta si trova in una cache condivisa.",
  "Request headers that change the response, so caches keep separate copies.":
    "Intestazioni di richiesta che cambiano la risposta, così le cache conservano copie separate.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Indica ai browser di usare solo HTTPS per questo host per un certo periodo.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Limita da dove possono essere caricati script, stili, frame e altre risorse.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Impedisce ai browser di indovinare un tipo di contenuto diverso da quello dichiarato.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Controlla se altri siti possono mostrare la pagina in un frame; frame-ancestors di CSP lo sostituisce.",
  "How much of the current URL to send in the Referer header.":
    "Quanta parte dell'URL attuale inviare nell'intestazione Referer.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Attiva o disattiva funzioni del browser come la fotocamera o la geolocalizzazione.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Isola la finestra della pagina dalle pagine cross-origin che apre o da cui viene aperta.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Richiede che le risorse incorporate consentano il caricamento, abilitando l'isolamento cross-origin.",
  "Limits which sites may embed this resource.":
    "Limita quali siti possono incorporare questa risorsa.",
  "Which origin may read the response, or * for any.":
    "Quale origine può leggere la risposta, oppure * per tutte.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Metodi consentiti per la richiesta effettiva, inviati nelle risposte di preflight.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "Intestazioni consentite per la richiesta effettiva, inviate nelle risposte di preflight.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Se la risposta può essere letta quando la richiesta include cookie o credenziali.",
  "Response headers that scripts may read beyond the safe defaults.":
    "Intestazioni di risposta che gli script possono leggere oltre a quelle sicure predefinite.",
  "How many seconds a preflight result may be cached.":
    "Per quanti secondi può essere memorizzato in cache il risultato di un preflight.",
  "Sent in a preflight to say which method the actual request will use.":
    "Inviato in un preflight per indicare il metodo della richiesta effettiva.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Inviato in un preflight per elencare le intestazioni della richiesta effettiva.",
  Null: "Nullo",
  "Start of Heading": "Inizio intestazione",
  "Start of Text": "Inizio testo",
  "End of Text": "Fine testo",
  "End of Transmission": "Fine trasmissione",
  Enquiry: "Richiesta",
  Acknowledge: "Conferma",
  Bell: "Campanello",
  Backspace: "Backspace",
  "Horizontal Tab": "Tabulazione orizzontale",
  "Line Feed": "Avanzamento riga",
  "Vertical Tab": "Tabulazione verticale",
  "Form Feed": "Avanzamento pagina",
  "Carriage Return": "Ritorno a capo",
  "Shift Out": "Shift Out",
  "Shift In": "Shift In",
  "Data Link Escape": "Escape collegamento dati",
  "Device Control 1 (XON)": "Controllo dispositivo 1 (XON)",
  "Device Control 2": "Controllo dispositivo 2",
  "Device Control 3 (XOFF)": "Controllo dispositivo 3 (XOFF)",
  "Device Control 4": "Controllo dispositivo 4",
  "Negative Acknowledge": "Conferma negativa",
  "Synchronous Idle": "Attesa sincrona",
  "End of Transmission Block": "Fine blocco di trasmissione",
  "End of Medium": "Fine supporto",
  Substitute: "Sostituzione",
  Escape: "Escape",
  "File Separator": "Separatore di file",
  "Group Separator": "Separatore di gruppo",
  "Record Separator": "Separatore di record",
  "Unit Separator": "Separatore di unità",
  "Set up": "Configurazione",
  "Stage and commit": "Stage e commit",
  Branches: "Branch",
  Remotes: "Remoti",
  History: "Cronologia",
  "Stash and tags": "Stash e tag",
  Undo: "Annulla",
  "Create a new repository in the current folder.":
    "Crea un nuovo repository nella cartella corrente.",
  "Copy a remote repository to your machine.": "Copia un repository remoto sul tuo computer.",
  "Set the name recorded in your commits.": "Imposta il nome registrato nei tuoi commit.",
  "Set the email recorded in your commits.": "Imposta l'email registrata nei tuoi commit.",
  "Show changed, staged, and untracked files.":
    "Mostra i file modificati, in stage e non tracciati.",
  "Stage a file's changes for the next commit.":
    "Mette in stage le modifiche di un file per il prossimo commit.",
  "Choose which changes to stage, piece by piece.":
    "Scegli quali modifiche mettere in stage, pezzo per pezzo.",
  "Record the staged changes with a message.": "Registra le modifiche in stage con un messaggio.",
  "Show changes that are not staged yet.": "Mostra le modifiche non ancora in stage.",
  "Show changes that are staged for the next commit.":
    "Mostra le modifiche in stage per il prossimo commit.",
  "Stop tracking a file but keep it on disk.":
    "Smette di tracciare un file ma lo mantiene sul disco.",
  "List local branches.": "Elenca i branch locali.",
  "Create a branch and switch to it.": "Crea un branch e passa a esso.",
  "Switch to an existing branch.": "Passa a un branch esistente.",
  "Merge another branch into the current one.": "Unisce un altro branch in quello corrente.",
  "Replay your commits on top of another branch.": "Riapplica i tuoi commit sopra un altro branch.",
  "Apply one commit from elsewhere to the current branch.":
    "Applica un singolo commit da altrove al branch corrente.",
  "Delete a branch that has been merged.": "Elimina un branch già unito.",
  "List remotes and their URLs.": "Elenca i remoti e i loro URL.",
  "Download new commits and branches without changing your work.":
    "Scarica nuovi commit e branch senza modificare il tuo lavoro.",
  "Fetch the remote branch and integrate it into the current one.":
    "Recupera il branch remoto e lo integra in quello corrente.",
  "Publish a branch and track it.": "Pubblica un branch e lo traccia.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Sovrascrive il branch remoto solo se nessun altro vi ha fatto push.",
  "Delete a branch on the remote.": "Elimina un branch sul remoto.",
  "Show history as a compact graph.": "Mostra la cronologia come un grafo compatto.",
  "Show a commit's message and changes.": "Mostra il messaggio e le modifiche di un commit.",
  "Show who last changed each line of a file.":
    "Mostra chi ha modificato per ultimo ogni riga di un file.",
  "List every position HEAD has been at, including lost commits.":
    "Elenca ogni posizione in cui è stato HEAD, compresi i commit persi.",
  "Search history for the commit that introduced a bug.":
    "Cerca nella cronologia il commit che ha introdotto un bug.",
  "Set aside uncommitted changes and clean the working tree.":
    "Mette da parte le modifiche non committate e pulisce l'albero di lavoro.",
  "Reapply the most recent stash and remove it.": "Riapplica lo stash più recente e lo rimuove.",
  "List saved stashes.": "Elenca gli stash salvati.",
  "Tag the current commit.": "Aggiunge un tag al commit corrente.",
  "Publish all local tags.": "Pubblica tutti i tag locali.",
  "Discard unstaged changes to a file.": "Scarta le modifiche non in stage di un file.",
  "Unstage a file but keep its changes.": "Toglie un file dallo stage ma ne mantiene le modifiche.",
  "Bring back a file as it was in an earlier commit.":
    "Ripristina un file com'era in un commit precedente.",
  "Add forgotten staged changes to the last commit.":
    "Aggiunge all'ultimo commit modifiche in stage dimenticate.",
  "Rewrite the last commit's message.": "Riscrive il messaggio dell'ultimo commit.",
  "Undo the last commit and keep its changes staged.":
    "Annulla l'ultimo commit e lascia le sue modifiche in stage.",
  "Throw away the last commit and its changes.": "Elimina l'ultimo commit e le sue modifiche.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Crea un nuovo commit che annulla uno precedente, sicuro sui branch condivisi.",
  "Undo a merge or rebase that just finished.": "Annulla un merge o un rebase appena concluso.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Torna dove si trovava HEAD prima dell'ultima modifica, usando il reflog.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Recupera un branch eliminato da un commit trovato nel reflog.",
  "Delete untracked files and folders.": "Elimina file e cartelle non tracciati.",
  Commit: "Commit",
  Branch: "Branch",
  Templates: "Modelli",
  "Custom lines": "Righe personalizzate",
  "One pattern per line": "Un pattern per riga",
  "Duplicate patterns are removed, keeping the first one.":
    "I pattern duplicati vengono rimossi, mantenendo il primo.",
  "Choose templates or add your own lines.": "Scegli dei modelli o aggiungi righe tue.",
  "Commit type": "Tipo di commit",
  "Short description": "Descrizione breve",
  "add login form": "add login form",
  Body: "Corpo",
  "Explain what changed and why.": "Spiega cosa è cambiato e perché.",
  "Breaking change": "Modifica incompatibile",
  "What breaks and how to migrate": "Cosa si rompe e come migrare",
  Issues: "Issue",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Messaggio di commit",
  "Header: {count} of 72 characters": "Intestazione: {count} di 72 caratteri",
  "Looks good.": "Tutto a posto.",
  "Add a short description.": "Aggiungi una descrizione breve.",
  "Keep the header under 72 characters.": "Mantieni l'intestazione sotto i 72 caratteri.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Usa l'imperativo, come “add” invece di “added” o “adds”.",
  "Start the description with a lowercase letter.":
    "Inizia la descrizione con una lettera minuscola.",
  "Leave out the period at the end of the description.":
    "Ometti il punto finale della descrizione.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "Nello scope usa solo lettere, numeri, punti, barre, trattini e trattini bassi.",
  "A new feature": "Una nuova funzionalità",
  "A bug fix": "Una correzione di bug",
  "Documentation only": "Solo documentazione",
  "Formatting that does not change behavior": "Formattazione che non cambia il comportamento",
  "A code change that is neither a fix nor a feature":
    "Una modifica al codice che non corregge bug né aggiunge funzionalità",
  "A performance improvement": "Un miglioramento delle prestazioni",
  "Adding or fixing tests": "Aggiunta o correzione di test",
  "Build system or dependencies": "Sistema di build o dipendenze",
  "Continuous integration": "Integrazione continua",
  "Maintenance that does not touch source or tests": "Manutenzione che non tocca sorgenti o test",
  "Reverts an earlier commit": "Annulla un commit precedente",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Descrizione",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Trattino",
  Underscore: "Trattino basso",
  "Maximum length": "Lunghezza massima",
  "Branch name": "Nome del branch",
  "Import cURL": "Importa cURL",
  "Paste a cURL command": "Incolla un comando cURL",
  Import: "Importa",
  "This cURL command could not be read: {error}":
    "Impossibile leggere questo comando cURL: {error}",
  "Imported the cURL command.": "Comando cURL importato.",
  Method: "Metodo",
  Send: "Invia",
  "Sending…": "Invio in corso…",
  Params: "Parametri",
  Auth: "Auth",
  Value: "Valore",
  Enabled: "Attivo",
  "Add parameter": "Aggiungi parametro",
  "Add header": "Aggiungi intestazione",
  "Add field": "Aggiungi campo",
  "Query parameters": "Parametri di query",
  "Request headers": "Intestazioni della richiesta",
  Authentication: "Autenticazione",
  Basic: "Basic",
  "Bearer token": "Bearer token",
  Username: "Nome utente",
  Password: "Password",
  "Body type": "Tipo di corpo",
  JSON: "JSON",
  "Form URL-encoded": "Modulo URL-encoded",
  "Multipart form": "Modulo multipart",
  "Raw text": "Testo semplice",
  "Form fields": "Campi del modulo",
  "This is not valid JSON; it will be sent as written.":
    "Non è JSON valido; verrà inviato così com'è.",
  "Set the Content-Type header for raw bodies.":
    "Imposta l'intestazione Content-Type per i corpi di testo semplice.",
  Status: "Stato",
  Time: "Tempo",
  Pretty: "Formattato",
  Raw: "Grezzo",
  "Redirected to {url}": "Reindirizzato a {url}",
  "The response is longer than shown; only the first part is displayed.":
    "La risposta è più lunga di quanto mostrato; viene visualizzata solo la prima parte.",
  "This response is binary and cannot be shown as text.":
    "Questa risposta è binaria e non può essere mostrata come testo.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "La richiesta non è riuscita. Il server potrebbe non consentire richieste da altri siti (CORS) o non essere raggiungibile.",
  "The request timed out or was canceled.": "La richiesta è scaduta o è stata annullata.",
  "Enter a URL that starts with http:// or https://.":
    "Inserisci un URL che inizi con http:// o https://.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Invia effettua la richiesta direttamente dal browser a questo server, senza cookie. Nient'altro lascia il dispositivo.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "I browser possono leggere solo le risposte dei server che consentono richieste cross-origin (CORS). Se Invia non riesce, copia il codice ed eseguilo fuori dal browser.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "I browser ignorano alcune intestazioni, come Cookie, Host e User-Agent, quando inviano da una pagina web.",
  Subnet: "Subnet",
  Range: "Intervallo",
  IPv6: "IPv6",
  Convert: "Converti",
  "Address and prefix": "Indirizzo e prefisso",
  "Prefix length": "Lunghezza del prefisso",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Inserisci un indirizzo IPv4 con prefisso o netmask, come 192.168.1.10/24.",
  Network: "Rete",
  Netmask: "Netmask",
  "Wildcard mask": "Wildcard mask",
  Broadcast: "Broadcast",
  "First usable host": "Primo host utilizzabile",
  "Last usable host": "Ultimo host utilizzabile",
  "Usable hosts": "Host utilizzabili",
  "Total addresses": "Indirizzi totali",
  "Netmask in binary": "Netmask in binario",
  "Address in binary": "Indirizzo in binario",
  Class: "Classe",
  "Address type": "Tipo di indirizzo",
  "Network to split": "Rete da suddividere",
  "Split by": "Suddividi per",
  "Number of subnets": "Numero di subnet",
  "Hosts per subnet": "Host per subnet",
  Count: "Numero",
  "{count} subnets of /{prefix}": "{count} subnet /{prefix}",
  "Showing the first {count}.": "Vengono mostrate le prime {count}.",
  "The new prefix must be between the network's prefix and /32.":
    "Il nuovo prefisso deve essere compreso tra il prefisso della rete e /32.",
  "First address": "Primo indirizzo",
  "Last address": "Ultimo indirizzo",
  "Enter two IPv4 addresses with the first not after the last.":
    "Inserisci due indirizzi IPv4, con il primo non successivo all'ultimo.",
  "{count} CIDR blocks cover this range.": "{count} blocchi CIDR coprono questo intervallo.",
  "CIDR blocks": "Blocchi CIDR",
  "IPv6 address and prefix": "Indirizzo IPv6 e prefisso",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Inserisci un indirizzo IPv6, facoltativamente con un prefisso come /64.",
  Compressed: "Compresso",
  Expanded: "Esteso",
  "First address in prefix": "Primo indirizzo del prefisso",
  "Last address in prefix": "Ultimo indirizzo del prefisso",
  "Addresses in prefix": "Indirizzi nel prefisso",
  "Embedded IPv4": "IPv4 incorporato",
  "Reverse DNS name": "Nome DNS inverso",
  "As an integer": "Come intero",
  "IPv4 address in any format": "Indirizzo IPv4 in qualsiasi formato",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Inserisci un indirizzo IPv4 in decimale puntato, intero, esadecimale, binario, ottale o IPv6 mappato IPv4.",
  "Dotted decimal": "Decimale puntato",
  Integer: "Intero",
  "Dotted hexadecimal": "Esadecimale puntato",
  "Dotted octal": "Ottale puntato",
  "IPv4-mapped IPv6": "IPv6 mappato IPv4",
  "IPv4-mapped IPv6 (hex)": "IPv6 mappato IPv4 (hex)",
  Public: "Pubblico",
  Private: "Privato",
  "Shared address space (CGNAT)": "Spazio di indirizzi condiviso (CGNAT)",
  Loopback: "Loopback",
  "Link-local": "Link-local",
  Documentation: "Documentazione",
  Benchmarking: "Benchmarking",
  Multicast: "Multicast",
  Reserved: "Riservato",
  "This network": "Questa rete",
  Unspecified: "Non specificato",
  "IPv4-mapped": "Mappato IPv4",
  "IPv4/IPv6 translation (NAT64)": "Traduzione IPv4/IPv6 (NAT64)",
  Discard: "Scarto",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Unique local (ULA)",
  "Site-local (deprecated)": "Site-local (deprecato)",
  "Global unicast": "Unicast globale",
  Yes: "Sì",
  No: "No",
  "Keyboard capture area": "Area di acquisizione tastiera",
  "Click here, then press keys.": "Fai clic qui, poi premi i tasti.",
  "Press any key": "Premi un tasto qualsiasi",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab sposta il focus fuori dall'area. Alcune scorciatoie del browser e del sistema non possono essere acquisite.",
  "Last event": "Ultimo evento",
  Key: "Tasto",
  Location: "Posizione",
  Standard: "Standard",
  Left: "Sinistra",
  Right: "Destra",
  Numpad: "Tastierino numerico",
  Modifiers: "Modificatori",
  Repeat: "Ripetizione",
  Composing: "Composizione",
  Shortcut: "Scorciatoia",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode e which sono deprecati; nel nuovo codice usa key e code.",
  Keyboard: "Tastiera",
  "Keys pressed so far: {count}": "Tasti premuti finora: {count}",
  "Event log": "Registro eventi",
  "No events yet.": "Ancora nessun evento.",
  "Base {base}": "Base {base}",
  "Custom base": "Base personalizzata",
  "Group digits": "Raggruppa cifre",
  "Uppercase letters": "Lettere maiuscole",
  "Not a valid number in base {base}.": "Numero non valido in base {base}.",
  "Two's complement": "Complemento a due",
  "Bit width": "Larghezza in bit",
  "{bits} bits": "{bits} bit",
  Signed: "Con segno",
  Unsigned: "Senza segno",
  "Does not fit in {bits} bits.": "Non sta in {bits} bit.",
  "Text as bytes": "Testo come byte",
  "Bit length": "Lunghezza in bit",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Scrivi un numero in un campo qualsiasi; gli altri si aggiornano mentre scrivi. Sono supportati numeri di qualsiasi dimensione.",
  "Not a valid semantic version.": "Versione semantica non valida.",
  Major: "Major",
  Minor: "Minor",
  Patch: "Patch",
  Prerelease: "Prerelease",
  "Build metadata": "Metadati di build",
  "Loose parsing": "Analisi tollerante",
  "Include prereleases in ranges": "Includi le prerelease negli intervalli",
  "Next versions": "Versioni successive",
  "Prerelease identifier": "Identificatore di prerelease",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "Confronta",
  "First version": "Prima versione",
  "Second version": "Seconda versione",
  "{first} is lower than {second}.": "{first} è inferiore a {second}.",
  "{first} is higher than {second}.": "{first} è superiore a {second}.",
  "{first} equals {second}.": "{first} è uguale a {second}.",
  "They differ in: {part}.": "Differiscono in: {part}.",
  "npm range": "Intervallo npm",
  "Not a valid range.": "Intervallo non valido.",
  Means: "Significa",
  Comparators: "Comparatori",
  "Lowest matching version": "Versione corrispondente più bassa",
  "any version": "qualsiasi versione",
  "at least {version}": "almeno {version}",
  "greater than {version}": "maggiore di {version}",
  "lower than {version}": "minore di {version}",
  "at most {version}": "al massimo {version}",
  "exactly {version}": "esattamente {version}",
  "Versions to check": "Versioni da verificare",
  "One version per line": "Una versione per riga",
  "Does not match": "Non corrisponde",
  "Highest match: {version}": "Corrispondenza più alta: {version}",
  "No version matches.": "Nessuna versione corrisponde.",
  Sort: "Ordina",
  "Versions to sort": "Versioni da ordinare",
  Ascending: "Crescente",
  Descending: "Decrescente",
  Sorted: "Ordinate",
  "Ignored lines that are not versions: {lines}": "Righe ignorate che non sono versioni: {lines}",
  Parse: "Analizza",
  Build: "Costruisci",
  UTM: "UTM",
  Clean: "Pulisci",
  GitHub: "GitHub",
  "This is not a valid URL.": "Questo non è un URL valido.",
  Protocol: "Protocollo",
  Host: "Host",
  Hostname: "Nome host",
  "Unicode hostname": "Nome host Unicode",
  Port: "Porta",
  "Default ({port})": "Predefinita ({port})",
  Path: "Percorso",
  Origin: "Origine",
  Fragment: "Frammento",
  "Path segments": "Segmenti del percorso",
  "Query parameters ({count})": "Parametri di query ({count})",
  "No query parameters.": "Nessun parametro di query.",
  "Base URL (optional)": "URL di base (facoltativo)",
  Parameters: "Parametri",
  "Array style": "Stile array",
  "Repeat name (a=1&a=2)": "Ripeti nome (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Parentesi (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Indice (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Virgola (a=1,2)",
  "Spaces as +": "Spazi come +",
  "Query string": "Stringa di query",
  "Full URL": "URL completo",
  "Website URL": "URL del sito",
  "Campaign source": "Sorgente della campagna",
  "Campaign medium": "Mezzo della campagna",
  "Campaign name": "Nome della campagna",
  "Campaign term": "Termine della campagna",
  "Campaign content": "Contenuto della campagna",
  "Campaign ID": "ID della campagna",
  Newsletter: "Newsletter",
  "QR code": "Codice QR",
  "Tagged URL": "URL con tag",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "Sorgente, mezzo e campagna sono i campi su cui si basano gli strumenti di analisi.",
  "URLs to clean": "URL da pulire",
  "One URL per line": "Un URL per riga",
  "Cleaned URLs": "URL puliti",
  "Removed {count} tracking parameters.": "Rimossi {count} parametri di tracciamento.",
  "Parameters to remove": "Parametri da rimuovere",
  "Tap a parameter to keep it.": "Tocca un parametro per mantenerlo.",
  "Also remove": "Rimuovi anche",
  "Names separated by commas; end with * to match a prefix.":
    "Nomi separati da virgole; termina con * per corrispondere a un prefisso.",
  "GitHub link": "Link GitHub",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Incolla un link GitHub a un repository, una cartella, un file, un file raw o SSH.",
  Repository: "Repository",
  "Branch or ref": "Branch o ref",
  "Default branch": "Branch predefinito",
  "Repository page": "Pagina del repository",
  "Raw file": "File raw",
  "File page": "Pagina del file",
  "Folder page": "Pagina della cartella",
  "Clone with HTTPS": "Clona con HTTPS",
  "Clone with SSH": "Clona con SSH",
  "Clone command": "Comando di clonazione",
  "jsDelivr CDN": "CDN jsDelivr",
  "User agent": "User agent",
  "Paste a User-Agent header": "Incolla un'intestazione User-Agent",
  "Use this browser": "Usa questo browser",
  Samples: "Esempi",
  Browser: "Browser",
  Engine: "Motore",
  "Operating system": "Sistema operativo",
  Device: "Dispositivo",
  "Device type": "Tipo di dispositivo",
  Vendor: "Produttore",
  Model: "Modello",
  Desktop: "Desktop",
  Mobile: "Mobile",
  Tablet: "Tablet",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Sconosciuto",
  "Bot or script": "Bot o script",
  "Likely a person's browser": "Probabilmente il browser di una persona",
  "Unnamed crawler": "Crawler senza nome",
  "Client hints": "Client hints",
  Brands: "Marchi",
  Platform: "Piattaforma",
  "Platform version": "Versione della piattaforma",
  Architecture: "Architettura",
  Bitness: "Bit",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "Le client hints descrivono solo questo browser e provengono dal browser stesso, non dal testo sopra.",
  "This browser does not provide User-Agent Client Hints.":
    "Questo browser non fornisce le User-Agent Client Hints.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "Il rilevamento dei bot cerca nomi di crawler noti e parole chiave comuni, quindi consideralo un indizio.",
};
