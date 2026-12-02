import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "Autorisations",
  Owner: "Propriétaire",
  Group: "Groupe",
  Others: "Autres",
  Read: "Lecture",
  Write: "Écriture",
  Execute: "Exécution",
  "Special bits": "Bits spéciaux",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Octal",
  Symbolic: "Symbolique",
  "Not a valid mode.": "Mode non valide.",
  Command: "Commande",
  "File or folder": "Fichier ou dossier",
  "Apply to folder contents (-R)": "Appliquer au contenu du dossier (-R)",
  "Octal command": "Commande octale",
  "Symbolic command": "Commande symbolique",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "Le propriétaire lit et écrit ; les autres lisent. Courant pour les fichiers.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "Le propriétaire a un accès complet ; les autres lisent et exécutent. Courant pour les programmes et dossiers.",
  "Only the owner reads and writes. For private files.":
    "Seul le propriétaire lit et écrit. Pour les fichiers privés.",
  "Only the owner has access. For private folders and scripts.":
    "Seul le propriétaire a accès. Pour les dossiers et scripts privés.",
  "Only the owner can read. For keys and secrets.":
    "Seul le propriétaire peut lire. Pour les clés et secrets.",
  "Owner and group read and write; others read. For shared project files.":
    "Le propriétaire et le groupe lisent et écrivent ; les autres lisent. Pour les fichiers de projet partagés.",
  "Everyone can read, write, and run. Avoid this.":
    "Tout le monde peut lire, écrire et exécuter. À éviter.",
  "Anyone on the system can change this file.":
    "N'importe qui sur le système peut modifier ce fichier.",
  Umask: "Umask",
  "New files": "Nouveaux fichiers",
  "New folders": "Nouveaux dossiers",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "L'umask retire des autorisations aux valeurs par défaut : 666 pour les fichiers et 777 pour les dossiers.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid exécute un programme en tant que son propriétaire, setgid en tant que son groupe, et le sticky bit ne permet qu'aux propriétaires de supprimer des fichiers dans un dossier partagé.",
  Editor: "Éditeur",
  Run: "Exécuter",
  "Auto-run": "Exécution automatique",
  Template: "Modèle",
  Blank: "Vide",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Console",
  "No console output yet.": "Aucune sortie de console pour l'instant.",
  "Preview of your code": "Aperçu de votre code",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Exécuter met à jour l'aperçu ; avec l'exécution automatique, il se met à jour peu après que vous arrêtez de taper.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "Le code s'exécute dans un cadre isolé qui ne peut accéder ni au réseau, ni à cette page, ni à vos données.",
  Code: "Code",
  "Paste or type code": "Collez ou saisissez du code",
  Language: "Langage",
  "Auto-detect": "Détection automatique",
  "Auto-detect ({language})": "Détection automatique ({language})",
  Theme: "Thème",
  Daylight: "Jour",
  Paper: "Papier",
  Midnight: "Minuit",
  Ocean: "Océan",
  Ember: "Braise",
  Forest: "Forêt",
  "Font size": "Taille de police",
  "Line numbers": "Numéros de ligne",
  "Window controls": "Boutons de fenêtre",
  Title: "Titre",
  Optional: "Facultatif",
  Layout: "Mise en page",
  "Fixed width": "Largeur fixe",
  Gradient: "Dégradé",
  "Solid color": "Couleur unie",
  Transparent: "Transparent",
  Colors: "Couleurs",
  Sunset: "Coucher de soleil",
  Grape: "Raisin",
  Mint: "Menthe",
  Peach: "Pêche",
  Slate: "Ardoise",
  "Download PNG": "Télécharger le PNG",
  "Download SVG": "Télécharger le SVG",
  "Copy image": "Copier l'image",
  "Could not copy the image.": "Impossible de copier l'image.",
  "Image of the code": "Image du code",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "Le PNG est dessiné au double de la taille affichée pour un texte net. Le code est seulement dessiné, jamais exécuté.",
  Search: "Rechercher",
  Cancel: "Annuler",
  "Clear text": "Effacer le texte",
  Section: "Section",
  "Status codes": "Codes d'état",
  Headers: "En-têtes",
  "MIME types": "Types MIME",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Requête",
  Response: "Réponse",
  Caching: "Cache",
  Security: "Sécurité",
  CORS: "CORS",
  Retryable: "Réessayable",
  "Cacheable by default": "Mise en cache par défaut",
  Example: "Exemple",
  Extension: "Extension",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Suppr",
  "No results for “{query}”.": "Aucun résultat pour « {query} ».",
  "Showing the first {count} matches. Search to narrow the list.":
    "Affichage des {count} premiers résultats. Recherchez pour affiner la liste.",
  Informational: "Information",
  Success: "Succès",
  Redirection: "Redirection",
  "Client error": "Erreur client",
  "Server error": "Erreur serveur",
  "The server received the request headers and the client may send the body.":
    "Le serveur a reçu les en-têtes et le client peut envoyer le corps.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "Le serveur passe au protocole demandé par le client, comme WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV : le serveur a accepté la requête mais ne l'a pas encore terminée.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "En-têtes préliminaires, comme des liens de préchargement, envoyés avant la réponse finale.",
  "The request succeeded and the body holds the result.":
    "La requête a réussi et le corps contient le résultat.",
  "A new resource was created, usually at the URL in the Location header.":
    "Une nouvelle ressource a été créée, généralement à l'URL de l'en-tête Location.",
  "The request was queued for processing that has not finished.":
    "La requête a été mise en file d'attente pour un traitement non terminé.",
  "A proxy modified the origin server's successful response.":
    "Un proxy a modifié la réponse réussie du serveur d'origine.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "La requête a réussi et il n'y a pas de corps, courant après une mise à jour ou une suppression.",
  "The request succeeded and the client should reset the form or view.":
    "La requête a réussi et le client doit réinitialiser le formulaire ou la vue.",
  "The body holds only the byte ranges the Range header asked for.":
    "Le corps ne contient que les plages d'octets demandées par l'en-tête Range.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV : le corps indique un état distinct pour chacune de plusieurs ressources.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV : les membres de cette liaison ont déjà été listés plus haut dans la réponse.",
  "The response is the result of instance manipulations, such as a delta update.":
    "La réponse résulte de manipulations d'instance, comme une mise à jour delta.",
  "Several representations are available and the client may choose one.":
    "Plusieurs représentations sont disponibles et le client peut en choisir une.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "La ressource a une nouvelle URL permanente ; les clients peuvent changer POST en GET.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "La ressource est temporairement à une autre URL ; les clients peuvent changer POST en GET.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Récupérez le résultat à une autre URL avec GET, généralement après un POST de formulaire.",
  "The cached copy is still valid, so no body is sent.":
    "La copie en cache est toujours valide, aucun corps n'est donc envoyé.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Obsolète : il fallait accéder à la ressource via un proxy.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "La ressource est temporairement à une autre URL ; répétez la même méthode et le même corps.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "La ressource a une nouvelle URL permanente ; répétez la même méthode et le même corps.",
  "The request is malformed, such as invalid syntax or parameters.":
    "La requête est mal formée, par exemple avec une syntaxe ou des paramètres non valides.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "L'authentification est absente ou non valide ; voir l'en-tête WWW-Authenticate.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Réservé aux flux de paiement ; certaines API l'utilisent pour les limites de facturation.",
  "The server understood the request but refuses it, even with credentials.":
    "Le serveur a compris la requête mais la refuse, même avec des identifiants.",
  "Nothing exists at this URL, or the server hides that it does.":
    "Rien n'existe à cette URL, ou le serveur cache que quelque chose existe.",
  "The resource does not support this method; the Allow header lists those it does.":
    "La ressource ne prend pas en charge cette méthode ; l'en-tête Allow liste celles qu'elle accepte.",
  "No representation matches the request's Accept headers.":
    "Aucune représentation ne correspond aux en-têtes Accept de la requête.",
  "The client must authenticate with the proxy first.":
    "Le client doit d'abord s'authentifier auprès du proxy.",
  "The server gave up waiting for the client to finish sending the request.":
    "Le serveur a cessé d'attendre que le client finisse d'envoyer la requête.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "La requête entre en conflit avec l'état actuel de la ressource, comme un conflit de modification.",
  "The resource was removed on purpose and will not come back.":
    "La ressource a été supprimée volontairement et ne reviendra pas.",
  "The request needs a Content-Length header.": "La requête nécessite un en-tête Content-Length.",
  "A conditional header such as If-Match did not hold.":
    "Un en-tête conditionnel comme If-Match n'est pas vérifié.",
  "The request body is larger than the server accepts.":
    "Le corps de la requête dépasse ce que le serveur accepte.",
  "The URL is longer than the server will process.":
    "L'URL est plus longue que ce que le serveur traite.",
  "The server does not accept the body's Content-Type.":
    "Le serveur n'accepte pas le Content-Type du corps.",
  "The requested byte range lies outside the resource.":
    "La plage d'octets demandée est en dehors de la ressource.",
  "The server cannot meet the request's Expect header.":
    "Le serveur ne peut pas satisfaire l'en-tête Expect de la requête.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "Un code né d'un poisson d'avril que certains serveurs utilisent pour refuser des requêtes avec humour.",
  "The request reached a server that cannot answer for this host.":
    "La requête a atteint un serveur qui ne peut pas répondre pour cet hôte.",
  "The body is well-formed but fails validation.":
    "Le corps est bien formé mais échoue à la validation.",
  "WebDAV: the resource is locked.": "WebDAV : la ressource est verrouillée.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV : la requête a échoué parce qu'une requête précédente a échoué.",
  "The server will not process a request that might be replayed from TLS early data.":
    "Le serveur ne traitera pas une requête susceptible d'être rejouée depuis les early data TLS.",
  "The client must switch to another protocol named in the Upgrade header.":
    "Le client doit passer à un autre protocole indiqué dans l'en-tête Upgrade.",
  "The server requires a conditional request to prevent lost updates.":
    "Le serveur exige une requête conditionnelle pour éviter les mises à jour perdues.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "Le client a atteint une limite de débit ; attendez le délai indiqué par Retry-After.",
  "The headers, or a single header, are too large.":
    "Les en-têtes, ou un seul en-tête, sont trop volumineux.",
  "The resource is blocked for legal reasons, such as a court order.":
    "La ressource est bloquée pour des raisons légales, comme une décision de justice.",
  "An unexpected error occurred on the server.":
    "Une erreur inattendue s'est produite sur le serveur.",
  "The server does not support the functionality the request needs.":
    "Le serveur ne prend pas en charge la fonctionnalité requise par la requête.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "Une passerelle ou un proxy a reçu une réponse non valide du serveur en amont.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "Le serveur est surchargé ou en maintenance ; Retry-After peut indiquer pour combien de temps.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "Une passerelle ou un proxy n'a pas reçu à temps de réponse du serveur en amont.",
  "The server does not support the request's HTTP version.":
    "Le serveur ne prend pas en charge la version HTTP de la requête.",
  "The server's content negotiation is misconfigured.":
    "La négociation de contenu du serveur est mal configurée.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV : le serveur ne peut pas stocker ce dont la requête a besoin.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV : le serveur a détecté une boucle infinie en traitant la requête.",
  "The request needs further extensions to be fulfilled.":
    "La requête nécessite d'autres extensions pour être satisfaite.",
  "The client must sign in to the network first, as on a captive portal.":
    "Le client doit d'abord se connecter au réseau, comme sur un portail captif.",
  "Media types the client can handle, in order of preference.":
    "Types de médias que le client accepte, par ordre de préférence.",
  "Compression formats the client understands.": "Formats de compression que le client comprend.",
  "Languages the user prefers for the response.":
    "Langues préférées de l'utilisateur pour la réponse.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Identifiants qui authentifient le client, comme un jeton bearer.",
  "The media type of the body, in requests and responses.":
    "Le type de média du corps, dans les requêtes et les réponses.",
  "The size of the body in bytes.": "La taille du corps en octets.",
  "Cookies the browser stored for this site.":
    "Cookies que le navigateur a enregistrés pour ce site.",
  "The host and port the request is for; required in HTTP/1.1.":
    "L'hôte et le port visés par la requête ; obligatoire en HTTP/1.1.",
  "Makes the request conditional on the ETag having changed.":
    "Rend la requête conditionnelle à un changement d'ETag.",
  "Makes the request conditional on the resource changing after a date.":
    "Rend la requête conditionnelle à une modification de la ressource après une date.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "Le schéma, l'hôte et le port à l'origine d'une requête cross-origin ou POST.",
  "The address of the page that linked to or requested the resource.":
    "L'adresse de la page qui a lié ou demandé la ressource.",
  "Identifies the client software making the request.":
    "Identifie le logiciel client qui effectue la requête.",
  "Asks for only part of the resource, by byte range.":
    "Demande seulement une partie de la ressource, par plage d'octets.",
  "Tells the server whether the request came from the same site or another one.":
    "Indique au serveur si la requête vient du même site ou d'un autre.",
  "The client IP addresses a request passed through proxies for.":
    "Les adresses IP du client pour lesquelles une requête a traversé des proxys.",
  "The compression applied to the body.": "La compression appliquée au corps.",
  "Whether to show the body inline or download it, and its file name.":
    "Afficher le corps dans la page ou le télécharger, et son nom de fichier.",
  "Where to go next after a redirect or a 201 Created.":
    "Où aller après une redirection ou un 201 Created.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Enregistre un cookie dans le navigateur, avec sa portée et sa durée de vie.",
  "How long to wait before trying again, in seconds or as a date.":
    "Combien de temps attendre avant de réessayer, en secondes ou sous forme de date.",
  "How to authenticate, sent with 401 responses.":
    "Comment s'authentifier ; envoyé avec les réponses 401.",
  "The methods the resource supports.": "Les méthodes prises en charge par la ressource.",
  "Which part of the resource a partial response holds.":
    "Quelle partie de la ressource contient une réponse partielle.",
  "Related resources, such as preload hints or pagination links.":
    "Ressources liées, comme des indications de préchargement ou des liens de pagination.",
  "The software that handled the request.": "Le logiciel qui a traité la requête.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Règles de cache, comme la durée de validité d'une réponse et qui peut la stocker.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "Un identifiant de cette version de la ressource, utilisé pour revalider les caches.",
  "When the resource last changed, used to revalidate caches.":
    "Date de dernière modification de la ressource, utilisée pour revalider les caches.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "Une date après laquelle la réponse est périmée ; max-age de Cache-Control est prioritaire.",
  "How many seconds the response has been in a shared cache.":
    "Depuis combien de secondes la réponse est dans un cache partagé.",
  "Request headers that change the response, so caches keep separate copies.":
    "En-têtes de requête qui modifient la réponse, pour que les caches gardent des copies séparées.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Indique aux navigateurs d'utiliser uniquement HTTPS pour cet hôte pendant une durée donnée.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Limite les origines d'où peuvent être chargés scripts, styles, cadres et autres ressources.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Empêche les navigateurs de deviner un type de contenu différent de celui déclaré.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Contrôle si d'autres sites peuvent afficher la page dans un cadre ; frame-ancestors de CSP le remplace.",
  "How much of the current URL to send in the Referer header.":
    "Quelle part de l'URL actuelle envoyer dans l'en-tête Referer.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Active ou désactive des fonctions du navigateur comme la caméra ou la géolocalisation.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Isole la fenêtre de la page des pages cross-origin qu'elle ouvre ou qui l'ouvrent.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Exige que les ressources intégrées autorisent leur chargement, ce qui active l'isolation cross-origin.",
  "Limits which sites may embed this resource.":
    "Limite les sites qui peuvent intégrer cette ressource.",
  "Which origin may read the response, or * for any.":
    "Quelle origine peut lire la réponse, ou * pour toutes.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Méthodes autorisées pour la requête réelle, envoyées dans les réponses de prévol.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "En-têtes autorisés pour la requête réelle, envoyés dans les réponses de prévol.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Si la réponse peut être lue quand la requête inclut des cookies ou des identifiants.",
  "Response headers that scripts may read beyond the safe defaults.":
    "En-têtes de réponse que les scripts peuvent lire en plus de ceux autorisés par défaut.",
  "How many seconds a preflight result may be cached.":
    "Combien de secondes le résultat d'un prévol peut être mis en cache.",
  "Sent in a preflight to say which method the actual request will use.":
    "Envoyé dans un prévol pour indiquer la méthode de la requête réelle.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Envoyé dans un prévol pour lister les en-têtes de la requête réelle.",
  Null: "Nul",
  "Start of Heading": "Début d'en-tête",
  "Start of Text": "Début de texte",
  "End of Text": "Fin de texte",
  "End of Transmission": "Fin de transmission",
  Enquiry: "Demande",
  Acknowledge: "Accusé de réception",
  Bell: "Sonnerie",
  Backspace: "Retour arrière",
  "Horizontal Tab": "Tabulation horizontale",
  "Line Feed": "Saut de ligne",
  "Vertical Tab": "Tabulation verticale",
  "Form Feed": "Saut de page",
  "Carriage Return": "Retour chariot",
  "Shift Out": "Hors code",
  "Shift In": "En code",
  "Data Link Escape": "Échappement de liaison de données",
  "Device Control 1 (XON)": "Contrôle de périphérique 1 (XON)",
  "Device Control 2": "Contrôle de périphérique 2",
  "Device Control 3 (XOFF)": "Contrôle de périphérique 3 (XOFF)",
  "Device Control 4": "Contrôle de périphérique 4",
  "Negative Acknowledge": "Accusé de réception négatif",
  "Synchronous Idle": "Synchronisation",
  "End of Transmission Block": "Fin de bloc de transmission",
  "End of Medium": "Fin de support",
  Substitute: "Substitution",
  Escape: "Échappement",
  "File Separator": "Séparateur de fichier",
  "Group Separator": "Séparateur de groupe",
  "Record Separator": "Séparateur d'enregistrement",
  "Unit Separator": "Séparateur d'unité",
  "Set up": "Configuration",
  "Stage and commit": "Indexer et committer",
  Branches: "Branches",
  Remotes: "Dépôts distants",
  History: "Historique",
  "Stash and tags": "Stash et tags",
  Undo: "Annuler",
  "Create a new repository in the current folder.": "Crée un nouveau dépôt dans le dossier actuel.",
  "Copy a remote repository to your machine.": "Copie un dépôt distant sur votre machine.",
  "Set the name recorded in your commits.": "Définit le nom enregistré dans vos commits.",
  "Set the email recorded in your commits.": "Définit l'e-mail enregistré dans vos commits.",
  "Show changed, staged, and untracked files.":
    "Affiche les fichiers modifiés, indexés et non suivis.",
  "Stage a file's changes for the next commit.":
    "Indexe les modifications d'un fichier pour le prochain commit.",
  "Choose which changes to stage, piece by piece.":
    "Choisissez les modifications à indexer, morceau par morceau.",
  "Record the staged changes with a message.":
    "Enregistre les modifications indexées avec un message.",
  "Show changes that are not staged yet.": "Affiche les modifications pas encore indexées.",
  "Show changes that are staged for the next commit.":
    "Affiche les modifications indexées pour le prochain commit.",
  "Stop tracking a file but keep it on disk.":
    "Arrête de suivre un fichier tout en le gardant sur le disque.",
  "List local branches.": "Liste les branches locales.",
  "Create a branch and switch to it.": "Crée une branche et bascule dessus.",
  "Switch to an existing branch.": "Bascule sur une branche existante.",
  "Merge another branch into the current one.":
    "Fusionne une autre branche dans la branche actuelle.",
  "Replay your commits on top of another branch.":
    "Rejoue vos commits par-dessus une autre branche.",
  "Apply one commit from elsewhere to the current branch.":
    "Applique un commit venu d'ailleurs à la branche actuelle.",
  "Delete a branch that has been merged.": "Supprime une branche déjà fusionnée.",
  "List remotes and their URLs.": "Liste les dépôts distants et leurs URL.",
  "Download new commits and branches without changing your work.":
    "Télécharge les nouveaux commits et branches sans modifier votre travail.",
  "Fetch the remote branch and integrate it into the current one.":
    "Récupère la branche distante et l'intègre à la branche actuelle.",
  "Publish a branch and track it.": "Publie une branche et la suit.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Écrase la branche distante seulement si personne d'autre n'y a poussé.",
  "Delete a branch on the remote.": "Supprime une branche sur le dépôt distant.",
  "Show history as a compact graph.": "Affiche l'historique sous forme de graphe compact.",
  "Show a commit's message and changes.": "Affiche le message et les modifications d'un commit.",
  "Show who last changed each line of a file.":
    "Montre qui a modifié en dernier chaque ligne d'un fichier.",
  "List every position HEAD has been at, including lost commits.":
    "Liste chaque position de HEAD, y compris les commits perdus.",
  "Search history for the commit that introduced a bug.":
    "Cherche dans l'historique le commit qui a introduit un bug.",
  "Set aside uncommitted changes and clean the working tree.":
    "Met de côté les modifications non committées et nettoie l'arbre de travail.",
  "Reapply the most recent stash and remove it.":
    "Réapplique le stash le plus récent et le supprime.",
  "List saved stashes.": "Liste les stashes enregistrés.",
  "Tag the current commit.": "Ajoute un tag au commit actuel.",
  "Publish all local tags.": "Publie tous les tags locaux.",
  "Discard unstaged changes to a file.": "Abandonne les modifications non indexées d'un fichier.",
  "Unstage a file but keep its changes.":
    "Retire un fichier de l'index en conservant ses modifications.",
  "Bring back a file as it was in an earlier commit.":
    "Restaure un fichier tel qu'il était dans un commit précédent.",
  "Add forgotten staged changes to the last commit.":
    "Ajoute au dernier commit des modifications indexées oubliées.",
  "Rewrite the last commit's message.": "Réécrit le message du dernier commit.",
  "Undo the last commit and keep its changes staged.":
    "Annule le dernier commit en gardant ses modifications indexées.",
  "Throw away the last commit and its changes.": "Supprime le dernier commit et ses modifications.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Crée un nouveau commit qui annule un commit précédent, sans risque sur les branches partagées.",
  "Undo a merge or rebase that just finished.":
    "Annule une fusion ou un rebase qui vient de se terminer.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Revient là où était HEAD avant la dernière modification, grâce au reflog.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Récupère une branche supprimée à partir d'un commit trouvé dans le reflog.",
  "Delete untracked files and folders.": "Supprime les fichiers et dossiers non suivis.",
  Commit: "Commit",
  Branch: "Branche",
  Templates: "Modèles",
  "Custom lines": "Lignes personnalisées",
  "One pattern per line": "Un motif par ligne",
  "Duplicate patterns are removed, keeping the first one.":
    "Les motifs en double sont supprimés ; le premier est conservé.",
  "Choose templates or add your own lines.":
    "Choisissez des modèles ou ajoutez vos propres lignes.",
  "Commit type": "Type de commit",
  "Short description": "Description courte",
  "add login form": "add login form",
  Body: "Corps",
  "Explain what changed and why.": "Expliquez ce qui a changé et pourquoi.",
  "Breaking change": "Changement incompatible",
  "What breaks and how to migrate": "Ce qui casse et comment migrer",
  Issues: "Tickets",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Message de commit",
  "Header: {count} of 72 characters": "En-tête : {count} sur 72 caractères",
  "Looks good.": "Tout est bon.",
  "Add a short description.": "Ajoutez une description courte.",
  "Keep the header under 72 characters.": "Gardez l'en-tête sous 72 caractères.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Utilisez l'impératif, comme « add » au lieu de « added » ou « adds ».",
  "Start the description with a lowercase letter.": "Commencez la description par une minuscule.",
  "Leave out the period at the end of the description.":
    "Omettez le point à la fin de la description.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "N'utilisez que des lettres, chiffres, points, barres obliques, tirets et tirets bas dans la portée.",
  "A new feature": "Une nouvelle fonctionnalité",
  "A bug fix": "Une correction de bug",
  "Documentation only": "Documentation uniquement",
  "Formatting that does not change behavior": "Mise en forme qui ne change pas le comportement",
  "A code change that is neither a fix nor a feature":
    "Une modification du code qui ne corrige rien et n'ajoute aucune fonctionnalité",
  "A performance improvement": "Une amélioration des performances",
  "Adding or fixing tests": "Ajout ou correction de tests",
  "Build system or dependencies": "Système de build ou dépendances",
  "Continuous integration": "Intégration continue",
  "Maintenance that does not touch source or tests":
    "Maintenance qui ne touche ni le code source ni les tests",
  "Reverts an earlier commit": "Annule un commit précédent",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Description",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Tiret",
  Underscore: "Tiret bas",
  "Maximum length": "Longueur maximale",
  "Branch name": "Nom de branche",
  "Import cURL": "Importer une commande cURL",
  "Paste a cURL command": "Collez une commande cURL",
  Import: "Importer",
  "This cURL command could not be read: {error}":
    "Impossible de lire cette commande cURL : {error}",
  "Imported the cURL command.": "Commande cURL importée.",
  Method: "Méthode",
  Send: "Envoyer",
  "Sending…": "Envoi…",
  Params: "Paramètres",
  Auth: "Auth",
  Value: "Valeur",
  Enabled: "Activé",
  "Add parameter": "Ajouter un paramètre",
  "Add header": "Ajouter un en-tête",
  "Add field": "Ajouter un champ",
  "Query parameters": "Paramètres de requête",
  "Request headers": "En-têtes de requête",
  Authentication: "Authentification",
  Basic: "Basic",
  "Bearer token": "Jeton bearer",
  Username: "Nom d'utilisateur",
  Password: "Mot de passe",
  "Body type": "Type de corps",
  JSON: "JSON",
  "Form URL-encoded": "Formulaire URL-encoded",
  "Multipart form": "Formulaire multipart",
  "Raw text": "Texte brut",
  "Form fields": "Champs du formulaire",
  "This is not valid JSON; it will be sent as written.":
    "Ce n'est pas du JSON valide ; il sera envoyé tel quel.",
  "Set the Content-Type header for raw bodies.":
    "Définissez l'en-tête Content-Type pour les corps bruts.",
  Status: "État",
  Time: "Durée",
  Pretty: "Formaté",
  Raw: "Brut",
  "Redirected to {url}": "Redirigé vers {url}",
  "The response is longer than shown; only the first part is displayed.":
    "La réponse est plus longue que ce qui est affiché ; seule la première partie est visible.",
  "This response is binary and cannot be shown as text.":
    "Cette réponse est binaire et ne peut pas être affichée sous forme de texte.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "La requête a échoué. Le serveur n'autorise peut-être pas les requêtes d'autres sites (CORS), ou il est injoignable.",
  "The request timed out or was canceled.": "La requête a expiré ou a été annulée.",
  "Enter a URL that starts with http:// or https://.":
    "Saisissez une URL commençant par http:// ou https://.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Envoyer effectue la requête directement depuis votre navigateur vers ce serveur, sans cookies. Rien d'autre ne quitte votre appareil.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "Les navigateurs ne peuvent lire que les réponses des serveurs qui autorisent les requêtes cross-origin (CORS). Si l'envoi échoue, copiez le code et exécutez-le hors du navigateur.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "Les navigateurs ignorent certains en-têtes, comme Cookie, Host et User-Agent, lors d'un envoi depuis une page web.",
  Subnet: "Sous-réseau",
  Range: "Plage",
  IPv6: "IPv6",
  Convert: "Convertir",
  "Address and prefix": "Adresse et préfixe",
  "Prefix length": "Longueur du préfixe",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Saisissez une adresse IPv4 avec un préfixe ou un masque, comme 192.168.1.10/24.",
  Network: "Réseau",
  Netmask: "Masque de réseau",
  "Wildcard mask": "Masque générique",
  Broadcast: "Diffusion",
  "First usable host": "Premier hôte utilisable",
  "Last usable host": "Dernier hôte utilisable",
  "Usable hosts": "Hôtes utilisables",
  "Total addresses": "Adresses au total",
  "Netmask in binary": "Masque en binaire",
  "Address in binary": "Adresse en binaire",
  Class: "Classe",
  "Address type": "Type d'adresse",
  "Network to split": "Réseau à découper",
  "Split by": "Découper par",
  "Number of subnets": "Nombre de sous-réseaux",
  "Hosts per subnet": "Hôtes par sous-réseau",
  Count: "Nombre",
  "{count} subnets of /{prefix}": "{count} sous-réseaux en /{prefix}",
  "Showing the first {count}.": "Affichage des {count} premiers.",
  "The new prefix must be between the network's prefix and /32.":
    "Le nouveau préfixe doit être compris entre le préfixe du réseau et /32.",
  "First address": "Première adresse",
  "Last address": "Dernière adresse",
  "Enter two IPv4 addresses with the first not after the last.":
    "Saisissez deux adresses IPv4, la première ne dépassant pas la dernière.",
  "{count} CIDR blocks cover this range.": "{count} blocs CIDR couvrent cette plage.",
  "CIDR blocks": "Blocs CIDR",
  "IPv6 address and prefix": "Adresse IPv6 et préfixe",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Saisissez une adresse IPv6, éventuellement avec un préfixe comme /64.",
  Compressed: "Compressée",
  Expanded: "Développée",
  "First address in prefix": "Première adresse du préfixe",
  "Last address in prefix": "Dernière adresse du préfixe",
  "Addresses in prefix": "Adresses dans le préfixe",
  "Embedded IPv4": "IPv4 intégrée",
  "Reverse DNS name": "Nom DNS inverse",
  "As an integer": "En entier",
  "IPv4 address in any format": "Adresse IPv4 dans n'importe quel format",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Saisissez une adresse IPv4 en décimal pointé, entier, hexadécimal, binaire, octal ou IPv6 mappée IPv4.",
  "Dotted decimal": "Décimal pointé",
  Integer: "Entier",
  "Dotted hexadecimal": "Hexadécimal pointé",
  "Dotted octal": "Octal pointé",
  "IPv4-mapped IPv6": "IPv6 mappée IPv4",
  "IPv4-mapped IPv6 (hex)": "IPv6 mappée IPv4 (hex)",
  Public: "Publique",
  Private: "Privée",
  "Shared address space (CGNAT)": "Espace d'adressage partagé (CGNAT)",
  Loopback: "Boucle locale",
  "Link-local": "Lien local",
  Documentation: "Documentation",
  Benchmarking: "Tests de performance",
  Multicast: "Multidiffusion",
  Reserved: "Réservée",
  "This network": "Ce réseau",
  Unspecified: "Non spécifiée",
  "IPv4-mapped": "Mappée IPv4",
  "IPv4/IPv6 translation (NAT64)": "Traduction IPv4/IPv6 (NAT64)",
  Discard: "Rejet",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Locale unique (ULA)",
  "Site-local (deprecated)": "Locale au site (obsolète)",
  "Global unicast": "Unicast global",
  Yes: "Oui",
  No: "Non",
  "Keyboard capture area": "Zone de capture du clavier",
  "Click here, then press keys.": "Cliquez ici, puis appuyez sur des touches.",
  "Press any key": "Appuyez sur une touche",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab fait sortir le focus de la zone. Certains raccourcis du navigateur et du système ne peuvent pas être capturés.",
  "Last event": "Dernier événement",
  Key: "Touche",
  Location: "Emplacement",
  Standard: "Standard",
  Left: "Gauche",
  Right: "Droite",
  Numpad: "Pavé numérique",
  Modifiers: "Modificateurs",
  Repeat: "Répétition",
  Composing: "Composition",
  Shortcut: "Raccourci",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode et which sont obsolètes ; utilisez key et code dans le nouveau code.",
  Keyboard: "Clavier",
  "Keys pressed so far: {count}": "Touches pressées jusqu'ici : {count}",
  "Event log": "Journal des événements",
  "No events yet.": "Aucun événement pour l'instant.",
  "Base {base}": "Base {base}",
  "Custom base": "Base personnalisée",
  "Group digits": "Grouper les chiffres",
  "Uppercase letters": "Lettres majuscules",
  "Not a valid number in base {base}.": "Nombre non valide en base {base}.",
  "Two's complement": "Complément à deux",
  "Bit width": "Largeur en bits",
  "{bits} bits": "{bits} bits",
  Signed: "Signé",
  Unsigned: "Non signé",
  "Does not fit in {bits} bits.": "Ne tient pas sur {bits} bits.",
  "Text as bytes": "Texte en octets",
  "Bit length": "Longueur en bits",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Saisissez un nombre dans n'importe quel champ ; les autres se mettent à jour pendant la saisie. Les nombres de toute taille sont pris en charge.",
  "Not a valid semantic version.": "Version sémantique non valide.",
  Major: "Majeure",
  Minor: "Mineure",
  Patch: "Correctif",
  Prerelease: "Préversion",
  "Build metadata": "Métadonnées de build",
  "Loose parsing": "Analyse tolérante",
  "Include prereleases in ranges": "Inclure les préversions dans les plages",
  "Next versions": "Versions suivantes",
  "Prerelease identifier": "Identifiant de préversion",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "Comparer",
  "First version": "Première version",
  "Second version": "Seconde version",
  "{first} is lower than {second}.": "{first} est inférieure à {second}.",
  "{first} is higher than {second}.": "{first} est supérieure à {second}.",
  "{first} equals {second}.": "{first} est égale à {second}.",
  "They differ in: {part}.": "Elles diffèrent par : {part}.",
  "npm range": "Plage npm",
  "Not a valid range.": "Plage non valide.",
  Means: "Signifie",
  Comparators: "Comparateurs",
  "Lowest matching version": "Plus basse version correspondante",
  "any version": "n'importe quelle version",
  "at least {version}": "au moins {version}",
  "greater than {version}": "supérieure à {version}",
  "lower than {version}": "inférieure à {version}",
  "at most {version}": "au plus {version}",
  "exactly {version}": "exactement {version}",
  "Versions to check": "Versions à vérifier",
  "One version per line": "Une version par ligne",
  "Does not match": "Ne correspond pas",
  "Highest match: {version}": "Meilleure correspondance : {version}",
  "No version matches.": "Aucune version ne correspond.",
  Sort: "Trier",
  "Versions to sort": "Versions à trier",
  Ascending: "Croissant",
  Descending: "Décroissant",
  Sorted: "Triées",
  "Ignored lines that are not versions: {lines}":
    "Lignes ignorées qui ne sont pas des versions : {lines}",
  Parse: "Analyser",
  Build: "Construire",
  UTM: "UTM",
  Clean: "Nettoyer",
  GitHub: "GitHub",
  "This is not a valid URL.": "Cette URL n'est pas valide.",
  Protocol: "Protocole",
  Host: "Hôte",
  Hostname: "Nom d'hôte",
  "Unicode hostname": "Nom d'hôte Unicode",
  Port: "Port",
  "Default ({port})": "Par défaut ({port})",
  Path: "Chemin",
  Origin: "Origine",
  Fragment: "Fragment",
  "Path segments": "Segments du chemin",
  "Query parameters ({count})": "Paramètres de requête ({count})",
  "No query parameters.": "Aucun paramètre de requête.",
  "Base URL (optional)": "URL de base (facultative)",
  Parameters: "Paramètres",
  "Array style": "Style des tableaux",
  "Repeat name (a=1&a=2)": "Nom répété (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Crochets (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Index (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Virgule (a=1,2)",
  "Spaces as +": "Espaces en +",
  "Query string": "Chaîne de requête",
  "Full URL": "URL complète",
  "Website URL": "URL du site",
  "Campaign source": "Source de la campagne",
  "Campaign medium": "Support de la campagne",
  "Campaign name": "Nom de la campagne",
  "Campaign term": "Terme de la campagne",
  "Campaign content": "Contenu de la campagne",
  "Campaign ID": "ID de la campagne",
  Newsletter: "Newsletter",
  "QR code": "Code QR",
  "Tagged URL": "URL balisée",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "La source, le support et la campagne sont les champs sur lesquels s'appuient les outils d'analyse.",
  "URLs to clean": "URL à nettoyer",
  "One URL per line": "Une URL par ligne",
  "Cleaned URLs": "URL nettoyées",
  "Removed {count} tracking parameters.": "{count} paramètres de suivi supprimés.",
  "Parameters to remove": "Paramètres à supprimer",
  "Tap a parameter to keep it.": "Touchez un paramètre pour le conserver.",
  "Also remove": "Supprimer aussi",
  "Names separated by commas; end with * to match a prefix.":
    "Noms séparés par des virgules ; terminez par * pour correspondre à un préfixe.",
  "GitHub link": "Lien GitHub",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Collez un lien GitHub vers un dépôt, un dossier, un fichier, un fichier brut ou SSH.",
  Repository: "Dépôt",
  "Branch or ref": "Branche ou référence",
  "Default branch": "Branche par défaut",
  "Repository page": "Page du dépôt",
  "Raw file": "Fichier brut",
  "File page": "Page du fichier",
  "Folder page": "Page du dossier",
  "Clone with HTTPS": "Cloner en HTTPS",
  "Clone with SSH": "Cloner en SSH",
  "Clone command": "Commande de clonage",
  "jsDelivr CDN": "CDN jsDelivr",
  "User agent": "User-agent",
  "Paste a User-Agent header": "Collez un en-tête User-Agent",
  "Use this browser": "Utiliser ce navigateur",
  Samples: "Exemples",
  Browser: "Navigateur",
  Engine: "Moteur",
  "Operating system": "Système d'exploitation",
  Device: "Appareil",
  "Device type": "Type d'appareil",
  Vendor: "Fabricant",
  Model: "Modèle",
  Desktop: "Ordinateur",
  Mobile: "Mobile",
  Tablet: "Tablette",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Inconnu",
  "Bot or script": "Bot ou script",
  "Likely a person's browser": "Probablement le navigateur d'une personne",
  "Unnamed crawler": "Robot sans nom",
  "Client hints": "Client hints",
  Brands: "Marques",
  Platform: "Plateforme",
  "Platform version": "Version de la plateforme",
  Architecture: "Architecture",
  Bitness: "Nombre de bits",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "Les client hints décrivent uniquement ce navigateur et proviennent du navigateur lui-même, pas du texte ci-dessus.",
  "This browser does not provide User-Agent Client Hints.":
    "Ce navigateur ne fournit pas de User-Agent Client Hints.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "La détection des bots repose sur des noms de robots connus et des mots-clés courants ; considérez-la comme un indice.",
};
