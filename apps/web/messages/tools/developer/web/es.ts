import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "Permisos",
  Owner: "Propietario",
  Group: "Grupo",
  Others: "Otros",
  Read: "Lectura",
  Write: "Escritura",
  Execute: "Ejecución",
  "Special bits": "Bits especiales",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Octal",
  Symbolic: "Simbólico",
  "Not a valid mode.": "No es un modo válido.",
  Command: "Comando",
  "File or folder": "Archivo o carpeta",
  "Apply to folder contents (-R)": "Aplicar al contenido de la carpeta (-R)",
  "Octal command": "Comando octal",
  "Symbolic command": "Comando simbólico",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "El propietario lee y escribe; el resto solo lee. Habitual en archivos.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "El propietario tiene acceso total; el resto lee y ejecuta. Habitual en programas y carpetas.",
  "Only the owner reads and writes. For private files.":
    "Solo el propietario lee y escribe. Para archivos privados.",
  "Only the owner has access. For private folders and scripts.":
    "Solo el propietario tiene acceso. Para carpetas y scripts privados.",
  "Only the owner can read. For keys and secrets.":
    "Solo el propietario puede leer. Para claves y secretos.",
  "Owner and group read and write; others read. For shared project files.":
    "Propietario y grupo leen y escriben; el resto lee. Para archivos de proyecto compartidos.",
  "Everyone can read, write, and run. Avoid this.":
    "Todos pueden leer, escribir y ejecutar. Evítalo.",
  "Anyone on the system can change this file.":
    "Cualquier usuario del sistema puede modificar este archivo.",
  Umask: "Umask",
  "New files": "Archivos nuevos",
  "New folders": "Carpetas nuevas",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "La umask quita permisos de los valores predeterminados: 666 para archivos y 777 para carpetas.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid ejecuta un programa como su propietario, setgid como su grupo, y el bit sticky permite que solo los propietarios borren archivos en una carpeta compartida.",
  Editor: "Editor",
  Run: "Ejecutar",
  "Auto-run": "Ejecución automática",
  Template: "Plantilla",
  Blank: "En blanco",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Consola",
  "No console output yet.": "Aún no hay salida en la consola.",
  "Preview of your code": "Vista previa de tu código",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Ejecutar actualiza la vista previa; con la ejecución automática, se actualiza poco después de que dejes de escribir.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "El código se ejecuta en un marco aislado que no puede acceder a la red, a esta página ni a tus datos.",
  Code: "Código",
  "Paste or type code": "Pega o escribe código",
  Language: "Lenguaje",
  "Auto-detect": "Detectar automáticamente",
  "Auto-detect ({language})": "Detectar automáticamente ({language})",
  Theme: "Tema",
  Daylight: "Día",
  Paper: "Papel",
  Midnight: "Medianoche",
  Ocean: "Océano",
  Ember: "Brasa",
  Forest: "Bosque",
  "Font size": "Tamaño de fuente",
  "Line numbers": "Números de línea",
  "Window controls": "Controles de ventana",
  Title: "Título",
  Optional: "Opcional",
  Layout: "Diseño",
  "Fixed width": "Ancho fijo",
  Gradient: "Degradado",
  "Solid color": "Color sólido",
  Transparent: "Transparente",
  Colors: "Colores",
  Sunset: "Atardecer",
  Grape: "Uva",
  Mint: "Menta",
  Peach: "Melocotón",
  Slate: "Pizarra",
  "Download PNG": "Descargar PNG",
  "Download SVG": "Descargar SVG",
  "Copy image": "Copiar imagen",
  "Could not copy the image.": "No se pudo copiar la imagen.",
  "Image of the code": "Imagen del código",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "El PNG se dibuja al doble del tamaño mostrado para que el texto se vea nítido. El código solo se dibuja, nunca se ejecuta.",
  Search: "Buscar",
  Cancel: "Cancelar",
  "Clear text": "Borrar texto",
  Section: "Sección",
  "Status codes": "Códigos de estado",
  Headers: "Encabezados",
  "MIME types": "Tipos MIME",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Solicitud",
  Response: "Respuesta",
  Caching: "Caché",
  Security: "Seguridad",
  CORS: "CORS",
  Retryable: "Reintentable",
  "Cacheable by default": "Almacenable en caché por defecto",
  Example: "Ejemplo",
  Extension: "Extensión",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Suprimir",
  "No results for “{query}”.": "No hay resultados para “{query}”.",
  "Showing the first {count} matches. Search to narrow the list.":
    "Se muestran las primeras {count} coincidencias. Busca para acotar la lista.",
  Informational: "Informativo",
  Success: "Éxito",
  Redirection: "Redirección",
  "Client error": "Error del cliente",
  "Server error": "Error del servidor",
  "The server received the request headers and the client may send the body.":
    "El servidor recibió los encabezados y el cliente puede enviar el cuerpo.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "El servidor cambia al protocolo que pidió el cliente, como WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV: el servidor aceptó la solicitud pero aún no la ha terminado.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "Encabezados preliminares, como enlaces de precarga, enviados antes de la respuesta final.",
  "The request succeeded and the body holds the result.":
    "La solicitud se completó y el cuerpo contiene el resultado.",
  "A new resource was created, usually at the URL in the Location header.":
    "Se creó un recurso nuevo, normalmente en la URL del encabezado Location.",
  "The request was queued for processing that has not finished.":
    "La solicitud quedó en cola para un procesamiento que no ha terminado.",
  "A proxy modified the origin server's successful response.":
    "Un proxy modificó la respuesta correcta del servidor de origen.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "La solicitud se completó y no hay cuerpo; habitual tras actualizar o eliminar.",
  "The request succeeded and the client should reset the form or view.":
    "La solicitud se completó y el cliente debe restablecer el formulario o la vista.",
  "The body holds only the byte ranges the Range header asked for.":
    "El cuerpo contiene solo los rangos de bytes pedidos en el encabezado Range.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV: el cuerpo indica un estado distinto para cada uno de varios recursos.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV: los miembros de este enlace ya se listaron antes en la respuesta.",
  "The response is the result of instance manipulations, such as a delta update.":
    "La respuesta es el resultado de manipulaciones de instancia, como una actualización delta.",
  "Several representations are available and the client may choose one.":
    "Hay varias representaciones disponibles y el cliente puede elegir una.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "El recurso tiene una nueva URL permanente; los clientes pueden cambiar POST por GET.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "El recurso está temporalmente en otra URL; los clientes pueden cambiar POST por GET.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Obtén el resultado de otra URL con GET, normalmente tras un POST de formulario.",
  "The cached copy is still valid, so no body is sent.":
    "La copia en caché sigue siendo válida, así que no se envía cuerpo.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Obsoleto: había que acceder al recurso a través de un proxy.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "El recurso está temporalmente en otra URL; repite el mismo método y cuerpo.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "El recurso tiene una nueva URL permanente; repite el mismo método y cuerpo.",
  "The request is malformed, such as invalid syntax or parameters.":
    "La solicitud está mal formada, por ejemplo con sintaxis o parámetros no válidos.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "Falta la autenticación o no es válida; consulta el encabezado WWW-Authenticate.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Reservado para flujos de pago; algunas API lo usan para límites de facturación.",
  "The server understood the request but refuses it, even with credentials.":
    "El servidor entendió la solicitud pero la rechaza, incluso con credenciales.",
  "Nothing exists at this URL, or the server hides that it does.":
    "No existe nada en esta URL, o el servidor oculta que existe.",
  "The resource does not support this method; the Allow header lists those it does.":
    "El recurso no admite este método; el encabezado Allow lista los que admite.",
  "No representation matches the request's Accept headers.":
    "Ninguna representación coincide con los encabezados Accept de la solicitud.",
  "The client must authenticate with the proxy first.":
    "El cliente debe autenticarse primero en el proxy.",
  "The server gave up waiting for the client to finish sending the request.":
    "El servidor dejó de esperar a que el cliente terminara de enviar la solicitud.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "La solicitud entra en conflicto con el estado actual del recurso, como un conflicto de edición.",
  "The resource was removed on purpose and will not come back.":
    "El recurso se eliminó a propósito y no volverá.",
  "The request needs a Content-Length header.":
    "La solicitud necesita un encabezado Content-Length.",
  "A conditional header such as If-Match did not hold.":
    "Un encabezado condicional como If-Match no se cumplió.",
  "The request body is larger than the server accepts.":
    "El cuerpo de la solicitud es mayor de lo que acepta el servidor.",
  "The URL is longer than the server will process.":
    "La URL es más larga de lo que el servidor procesa.",
  "The server does not accept the body's Content-Type.":
    "El servidor no acepta el Content-Type del cuerpo.",
  "The requested byte range lies outside the resource.":
    "El rango de bytes pedido está fuera del recurso.",
  "The server cannot meet the request's Expect header.":
    "El servidor no puede cumplir el encabezado Expect de la solicitud.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "Un código de broma del Día de los Inocentes que algunos servidores usan para rechazar solicitudes en tono humorístico.",
  "The request reached a server that cannot answer for this host.":
    "La solicitud llegó a un servidor que no puede responder por este host.",
  "The body is well-formed but fails validation.":
    "El cuerpo está bien formado pero no supera la validación.",
  "WebDAV: the resource is locked.": "WebDAV: el recurso está bloqueado.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV: la solicitud falló porque falló una solicitud anterior.",
  "The server will not process a request that might be replayed from TLS early data.":
    "El servidor no procesará una solicitud que podría repetirse desde datos tempranos de TLS.",
  "The client must switch to another protocol named in the Upgrade header.":
    "El cliente debe cambiar al protocolo indicado en el encabezado Upgrade.",
  "The server requires a conditional request to prevent lost updates.":
    "El servidor exige una solicitud condicional para evitar actualizaciones perdidas.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "El cliente alcanzó un límite de frecuencia; espera lo que indique Retry-After.",
  "The headers, or a single header, are too large.":
    "Los encabezados, o un solo encabezado, son demasiado grandes.",
  "The resource is blocked for legal reasons, such as a court order.":
    "El recurso está bloqueado por motivos legales, como una orden judicial.",
  "An unexpected error occurred on the server.": "Se produjo un error inesperado en el servidor.",
  "The server does not support the functionality the request needs.":
    "El servidor no admite la funcionalidad que necesita la solicitud.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "Una pasarela o proxy recibió una respuesta no válida del servidor de origen.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "El servidor está sobrecargado o en mantenimiento; Retry-After puede indicar por cuánto tiempo.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "Una pasarela o proxy no recibió a tiempo la respuesta del servidor de origen.",
  "The server does not support the request's HTTP version.":
    "El servidor no admite la versión de HTTP de la solicitud.",
  "The server's content negotiation is misconfigured.":
    "La negociación de contenido del servidor está mal configurada.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV: el servidor no puede almacenar lo que necesita la solicitud.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV: el servidor encontró un bucle infinito al procesar la solicitud.",
  "The request needs further extensions to be fulfilled.":
    "La solicitud necesita más extensiones para cumplirse.",
  "The client must sign in to the network first, as on a captive portal.":
    "El cliente debe iniciar sesión primero en la red, como en un portal cautivo.",
  "Media types the client can handle, in order of preference.":
    "Tipos de medios que admite el cliente, por orden de preferencia.",
  "Compression formats the client understands.": "Formatos de compresión que entiende el cliente.",
  "Languages the user prefers for the response.":
    "Idiomas que prefiere el usuario para la respuesta.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Credenciales que autentican al cliente, como un token de portador.",
  "The media type of the body, in requests and responses.":
    "El tipo de medio del cuerpo, en solicitudes y respuestas.",
  "The size of the body in bytes.": "El tamaño del cuerpo en bytes.",
  "Cookies the browser stored for this site.": "Cookies que el navegador guardó para este sitio.",
  "The host and port the request is for; required in HTTP/1.1.":
    "El host y el puerto a los que va la solicitud; obligatorio en HTTP/1.1.",
  "Makes the request conditional on the ETag having changed.":
    "Hace que la solicitud dependa de que el ETag haya cambiado.",
  "Makes the request conditional on the resource changing after a date.":
    "Hace que la solicitud dependa de que el recurso haya cambiado después de una fecha.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "El esquema, host y puerto que iniciaron una solicitud entre orígenes o POST.",
  "The address of the page that linked to or requested the resource.":
    "La dirección de la página que enlazó o solicitó el recurso.",
  "Identifies the client software making the request.":
    "Identifica el software cliente que hace la solicitud.",
  "Asks for only part of the resource, by byte range.":
    "Pide solo una parte del recurso, por rango de bytes.",
  "Tells the server whether the request came from the same site or another one.":
    "Indica al servidor si la solicitud vino del mismo sitio o de otro.",
  "The client IP addresses a request passed through proxies for.":
    "Las IP del cliente por las que una solicitud pasó a través de proxies.",
  "The compression applied to the body.": "La compresión aplicada al cuerpo.",
  "Whether to show the body inline or download it, and its file name.":
    "Si mostrar el cuerpo en línea o descargarlo, y su nombre de archivo.",
  "Where to go next after a redirect or a 201 Created.":
    "Adónde ir después de una redirección o de un 201 Created.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Guarda una cookie en el navegador, con su alcance y duración.",
  "How long to wait before trying again, in seconds or as a date.":
    "Cuánto esperar antes de reintentar, en segundos o como fecha.",
  "How to authenticate, sent with 401 responses.":
    "Cómo autenticarse; se envía con las respuestas 401.",
  "The methods the resource supports.": "Los métodos que admite el recurso.",
  "Which part of the resource a partial response holds.":
    "Qué parte del recurso contiene una respuesta parcial.",
  "Related resources, such as preload hints or pagination links.":
    "Recursos relacionados, como sugerencias de precarga o enlaces de paginación.",
  "The software that handled the request.": "El software que gestionó la solicitud.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Reglas de caché, como cuánto tiempo sigue fresca una respuesta y quién puede guardarla.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "Un identificador de esta versión del recurso, usado para revalidar cachés.",
  "When the resource last changed, used to revalidate caches.":
    "Cuándo cambió el recurso por última vez, usado para revalidar cachés.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "Fecha tras la cual la respuesta caduca; max-age de Cache-Control tiene prioridad.",
  "How many seconds the response has been in a shared cache.":
    "Cuántos segundos lleva la respuesta en una caché compartida.",
  "Request headers that change the response, so caches keep separate copies.":
    "Encabezados de solicitud que cambian la respuesta, para que las cachés guarden copias separadas.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Indica a los navegadores que usen solo HTTPS con este host durante un tiempo.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Limita desde dónde se pueden cargar scripts, estilos, marcos y otros recursos.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Impide que los navegadores adivinen un tipo de contenido distinto del declarado.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Controla si otros sitios pueden mostrar la página en un marco; frame-ancestors de CSP lo sustituye.",
  "How much of the current URL to send in the Referer header.":
    "Cuánto de la URL actual enviar en el encabezado Referer.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Activa o desactiva funciones del navegador como la cámara o la geolocalización.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Aísla la ventana de la página de las páginas de otros orígenes que abre o que la abren.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Exige que los recursos incrustados permitan su carga, lo que habilita el aislamiento entre orígenes.",
  "Limits which sites may embed this resource.": "Limita qué sitios pueden incrustar este recurso.",
  "Which origin may read the response, or * for any.":
    "Qué origen puede leer la respuesta, o * para cualquiera.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Métodos permitidos para la solicitud real, enviados en respuestas de verificación previa.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "Encabezados permitidos para la solicitud real, enviados en respuestas de verificación previa.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Si la respuesta se puede leer cuando la solicitud incluye cookies o credenciales.",
  "Response headers that scripts may read beyond the safe defaults.":
    "Encabezados de respuesta que los scripts pueden leer además de los seguros por defecto.",
  "How many seconds a preflight result may be cached.":
    "Cuántos segundos se puede guardar en caché el resultado de una verificación previa.",
  "Sent in a preflight to say which method the actual request will use.":
    "Se envía en una verificación previa para indicar qué método usará la solicitud real.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Se envía en una verificación previa para listar los encabezados que enviará la solicitud real.",
  Null: "Nulo",
  "Start of Heading": "Inicio de encabezado",
  "Start of Text": "Inicio de texto",
  "End of Text": "Fin de texto",
  "End of Transmission": "Fin de transmisión",
  Enquiry: "Consulta",
  Acknowledge: "Acuse de recibo",
  Bell: "Campana",
  Backspace: "Retroceso",
  "Horizontal Tab": "Tabulación horizontal",
  "Line Feed": "Salto de línea",
  "Vertical Tab": "Tabulación vertical",
  "Form Feed": "Avance de página",
  "Carriage Return": "Retorno de carro",
  "Shift Out": "Desplazamiento fuera",
  "Shift In": "Desplazamiento dentro",
  "Data Link Escape": "Escape de enlace de datos",
  "Device Control 1 (XON)": "Control de dispositivo 1 (XON)",
  "Device Control 2": "Control de dispositivo 2",
  "Device Control 3 (XOFF)": "Control de dispositivo 3 (XOFF)",
  "Device Control 4": "Control de dispositivo 4",
  "Negative Acknowledge": "Acuse negativo",
  "Synchronous Idle": "Inactividad síncrona",
  "End of Transmission Block": "Fin de bloque de transmisión",
  "End of Medium": "Fin del medio",
  Substitute: "Sustituto",
  Escape: "Escape",
  "File Separator": "Separador de archivo",
  "Group Separator": "Separador de grupo",
  "Record Separator": "Separador de registro",
  "Unit Separator": "Separador de unidad",
  "Set up": "Configuración",
  "Stage and commit": "Preparar y confirmar",
  Branches: "Ramas",
  Remotes: "Remotos",
  History: "Historial",
  "Stash and tags": "Stash y etiquetas",
  Undo: "Deshacer",
  "Create a new repository in the current folder.":
    "Crea un repositorio nuevo en la carpeta actual.",
  "Copy a remote repository to your machine.": "Copia un repositorio remoto a tu equipo.",
  "Set the name recorded in your commits.": "Define el nombre que se registra en tus commits.",
  "Set the email recorded in your commits.": "Define el correo que se registra en tus commits.",
  "Show changed, staged, and untracked files.":
    "Muestra archivos modificados, preparados y sin seguimiento.",
  "Stage a file's changes for the next commit.":
    "Prepara los cambios de un archivo para el próximo commit.",
  "Choose which changes to stage, piece by piece.":
    "Elige qué cambios preparar, fragmento a fragmento.",
  "Record the staged changes with a message.": "Registra los cambios preparados con un mensaje.",
  "Show changes that are not staged yet.": "Muestra los cambios que aún no están preparados.",
  "Show changes that are staged for the next commit.":
    "Muestra los cambios preparados para el próximo commit.",
  "Stop tracking a file but keep it on disk.":
    "Deja de seguir un archivo pero lo conserva en el disco.",
  "List local branches.": "Lista las ramas locales.",
  "Create a branch and switch to it.": "Crea una rama y cambia a ella.",
  "Switch to an existing branch.": "Cambia a una rama existente.",
  "Merge another branch into the current one.": "Fusiona otra rama en la actual.",
  "Replay your commits on top of another branch.": "Reaplica tus commits encima de otra rama.",
  "Apply one commit from elsewhere to the current branch.":
    "Aplica un commit de otro sitio a la rama actual.",
  "Delete a branch that has been merged.": "Elimina una rama ya fusionada.",
  "List remotes and their URLs.": "Lista los remotos y sus URL.",
  "Download new commits and branches without changing your work.":
    "Descarga commits y ramas nuevos sin cambiar tu trabajo.",
  "Fetch the remote branch and integrate it into the current one.":
    "Obtiene la rama remota y la integra en la actual.",
  "Publish a branch and track it.": "Publica una rama y la sigue.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Sobrescribe la rama remota solo si nadie más ha hecho push en ella.",
  "Delete a branch on the remote.": "Elimina una rama en el remoto.",
  "Show history as a compact graph.": "Muestra el historial como un gráfico compacto.",
  "Show a commit's message and changes.": "Muestra el mensaje y los cambios de un commit.",
  "Show who last changed each line of a file.":
    "Muestra quién cambió por última vez cada línea de un archivo.",
  "List every position HEAD has been at, including lost commits.":
    "Lista cada posición en la que ha estado HEAD, incluidos commits perdidos.",
  "Search history for the commit that introduced a bug.":
    "Busca en el historial el commit que introdujo un error.",
  "Set aside uncommitted changes and clean the working tree.":
    "Aparta los cambios sin confirmar y limpia el árbol de trabajo.",
  "Reapply the most recent stash and remove it.":
    "Vuelve a aplicar el stash más reciente y lo elimina.",
  "List saved stashes.": "Lista los stashes guardados.",
  "Tag the current commit.": "Etiqueta el commit actual.",
  "Publish all local tags.": "Publica todas las etiquetas locales.",
  "Discard unstaged changes to a file.": "Descarta los cambios no preparados de un archivo.",
  "Unstage a file but keep its changes.":
    "Quita un archivo del área de preparación pero conserva sus cambios.",
  "Bring back a file as it was in an earlier commit.":
    "Recupera un archivo tal como estaba en un commit anterior.",
  "Add forgotten staged changes to the last commit.":
    "Añade al último commit cambios preparados que olvidaste.",
  "Rewrite the last commit's message.": "Reescribe el mensaje del último commit.",
  "Undo the last commit and keep its changes staged.":
    "Deshace el último commit y deja sus cambios preparados.",
  "Throw away the last commit and its changes.": "Descarta el último commit y sus cambios.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Crea un commit nuevo que deshace uno anterior, seguro en ramas compartidas.",
  "Undo a merge or rebase that just finished.": "Deshace una fusión o un rebase recién terminados.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Vuelve adonde estaba HEAD antes del último cambio, usando el reflog.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Recupera una rama eliminada desde un commit encontrado en el reflog.",
  "Delete untracked files and folders.": "Elimina archivos y carpetas sin seguimiento.",
  Commit: "Commit",
  Branch: "Rama",
  Templates: "Plantillas",
  "Custom lines": "Líneas personalizadas",
  "One pattern per line": "Un patrón por línea",
  "Duplicate patterns are removed, keeping the first one.":
    "Se eliminan los patrones duplicados y se conserva el primero.",
  "Choose templates or add your own lines.": "Elige plantillas o añade tus propias líneas.",
  "Commit type": "Tipo de commit",
  "Short description": "Descripción breve",
  "add login form": "add login form",
  Body: "Cuerpo",
  "Explain what changed and why.": "Explica qué cambió y por qué.",
  "Breaking change": "Cambio incompatible",
  "What breaks and how to migrate": "Qué se rompe y cómo migrar",
  Issues: "Incidencias",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Mensaje del commit",
  "Header: {count} of 72 characters": "Encabezado: {count} de 72 caracteres",
  "Looks good.": "Todo correcto.",
  "Add a short description.": "Añade una descripción breve.",
  "Keep the header under 72 characters.": "Mantén el encabezado por debajo de 72 caracteres.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Usa el imperativo, como “add” en lugar de “added” o “adds”.",
  "Start the description with a lowercase letter.": "Empieza la descripción con minúscula.",
  "Leave out the period at the end of the description.": "Omite el punto final de la descripción.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "Usa solo letras, números, puntos, barras, guiones y guiones bajos en el ámbito.",
  "A new feature": "Una funcionalidad nueva",
  "A bug fix": "Una corrección de errores",
  "Documentation only": "Solo documentación",
  "Formatting that does not change behavior": "Formato que no cambia el comportamiento",
  "A code change that is neither a fix nor a feature":
    "Un cambio de código que no corrige ni añade funcionalidades",
  "A performance improvement": "Una mejora de rendimiento",
  "Adding or fixing tests": "Añadir o corregir pruebas",
  "Build system or dependencies": "Sistema de compilación o dependencias",
  "Continuous integration": "Integración continua",
  "Maintenance that does not touch source or tests":
    "Mantenimiento que no toca el código fuente ni las pruebas",
  "Reverts an earlier commit": "Revierte un commit anterior",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Descripción",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Guion",
  Underscore: "Guion bajo",
  "Maximum length": "Longitud máxima",
  "Branch name": "Nombre de la rama",
  "Import cURL": "Importar cURL",
  "Paste a cURL command": "Pega un comando cURL",
  Import: "Importar",
  "This cURL command could not be read: {error}": "No se pudo leer este comando cURL: {error}",
  "Imported the cURL command.": "Se importó el comando cURL.",
  Method: "Método",
  Send: "Enviar",
  "Sending…": "Enviando…",
  Params: "Parámetros",
  Auth: "Autenticación",
  Value: "Valor",
  Enabled: "Activado",
  "Add parameter": "Añadir parámetro",
  "Add header": "Añadir encabezado",
  "Add field": "Añadir campo",
  "Query parameters": "Parámetros de consulta",
  "Request headers": "Encabezados de la solicitud",
  Authentication: "Autenticación",
  Basic: "Básica",
  "Bearer token": "Token de portador",
  Username: "Usuario",
  Password: "Contraseña",
  "Body type": "Tipo de cuerpo",
  JSON: "JSON",
  "Form URL-encoded": "Formulario URL-encoded",
  "Multipart form": "Formulario multipart",
  "Raw text": "Texto sin formato",
  "Form fields": "Campos del formulario",
  "This is not valid JSON; it will be sent as written.":
    "No es JSON válido; se enviará tal como está escrito.",
  "Set the Content-Type header for raw bodies.":
    "Define el encabezado Content-Type para cuerpos sin formato.",
  Status: "Estado",
  Time: "Tiempo",
  Pretty: "Formateado",
  Raw: "Sin formato",
  "Redirected to {url}": "Redirigido a {url}",
  "The response is longer than shown; only the first part is displayed.":
    "La respuesta es más larga de lo que se muestra; solo se ve la primera parte.",
  "This response is binary and cannot be shown as text.":
    "Esta respuesta es binaria y no se puede mostrar como texto.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "La solicitud falló. Puede que el servidor no permita solicitudes de otros sitios web (CORS) o que no se haya podido conectar.",
  "The request timed out or was canceled.": "Se agotó el tiempo de la solicitud o se canceló.",
  "Enter a URL that starts with http:// or https://.":
    "Escribe una URL que empiece por http:// o https://.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Enviar hace la solicitud directamente desde tu navegador a este servidor, sin cookies. Nada más sale de tu dispositivo.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "Los navegadores solo pueden leer respuestas de servidores que permiten solicitudes entre orígenes (CORS). Si Enviar falla, copia el código y ejecútalo fuera del navegador.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "Los navegadores ignoran algunos encabezados, como Cookie, Host y User-Agent, al enviar desde una página web.",
  Subnet: "Subred",
  Range: "Rango",
  IPv6: "IPv6",
  Convert: "Convertir",
  "Address and prefix": "Dirección y prefijo",
  "Prefix length": "Longitud del prefijo",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Escribe una dirección IPv4 con un prefijo o máscara, como 192.168.1.10/24.",
  Network: "Red",
  Netmask: "Máscara de red",
  "Wildcard mask": "Máscara comodín",
  Broadcast: "Difusión",
  "First usable host": "Primer host utilizable",
  "Last usable host": "Último host utilizable",
  "Usable hosts": "Hosts utilizables",
  "Total addresses": "Direcciones totales",
  "Netmask in binary": "Máscara de red en binario",
  "Address in binary": "Dirección en binario",
  Class: "Clase",
  "Address type": "Tipo de dirección",
  "Network to split": "Red que dividir",
  "Split by": "Dividir por",
  "Number of subnets": "Número de subredes",
  "Hosts per subnet": "Hosts por subred",
  Count: "Cantidad",
  "{count} subnets of /{prefix}": "{count} subredes de /{prefix}",
  "Showing the first {count}.": "Se muestran las primeras {count}.",
  "The new prefix must be between the network's prefix and /32.":
    "El nuevo prefijo debe estar entre el prefijo de la red y /32.",
  "First address": "Primera dirección",
  "Last address": "Última dirección",
  "Enter two IPv4 addresses with the first not after the last.":
    "Escribe dos direcciones IPv4, la primera no posterior a la última.",
  "{count} CIDR blocks cover this range.": "{count} bloques CIDR cubren este rango.",
  "CIDR blocks": "Bloques CIDR",
  "IPv6 address and prefix": "Dirección IPv6 y prefijo",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Escribe una dirección IPv6, opcionalmente con un prefijo como /64.",
  Compressed: "Comprimida",
  Expanded: "Expandida",
  "First address in prefix": "Primera dirección del prefijo",
  "Last address in prefix": "Última dirección del prefijo",
  "Addresses in prefix": "Direcciones en el prefijo",
  "Embedded IPv4": "IPv4 incrustada",
  "Reverse DNS name": "Nombre DNS inverso",
  "As an integer": "Como entero",
  "IPv4 address in any format": "Dirección IPv4 en cualquier formato",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Escribe una dirección IPv4 en decimal con puntos, entero, hexadecimal, binario, octal o IPv6 asignada a IPv4.",
  "Dotted decimal": "Decimal con puntos",
  Integer: "Entero",
  "Dotted hexadecimal": "Hexadecimal con puntos",
  "Dotted octal": "Octal con puntos",
  "IPv4-mapped IPv6": "IPv6 asignada a IPv4",
  "IPv4-mapped IPv6 (hex)": "IPv6 asignada a IPv4 (hex)",
  Public: "Pública",
  Private: "Privada",
  "Shared address space (CGNAT)": "Espacio de direcciones compartido (CGNAT)",
  Loopback: "Loopback",
  "Link-local": "Enlace local",
  Documentation: "Documentación",
  Benchmarking: "Pruebas de rendimiento",
  Multicast: "Multidifusión",
  Reserved: "Reservada",
  "This network": "Esta red",
  Unspecified: "Sin especificar",
  "IPv4-mapped": "Asignada a IPv4",
  "IPv4/IPv6 translation (NAT64)": "Traducción IPv4/IPv6 (NAT64)",
  Discard: "Descarte",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Local única (ULA)",
  "Site-local (deprecated)": "Local de sitio (obsoleta)",
  "Global unicast": "Unidifusión global",
  Yes: "Sí",
  No: "No",
  "Keyboard capture area": "Área de captura del teclado",
  "Click here, then press keys.": "Haz clic aquí y pulsa teclas.",
  "Press any key": "Pulsa cualquier tecla",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab saca el foco del área. Algunos atajos del navegador y del sistema no se pueden capturar.",
  "Last event": "Último evento",
  Key: "Tecla",
  Location: "Ubicación",
  Standard: "Estándar",
  Left: "Izquierda",
  Right: "Derecha",
  Numpad: "Teclado numérico",
  Modifiers: "Modificadores",
  Repeat: "Repetición",
  Composing: "Composición",
  Shortcut: "Atajo",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode y which están obsoletos; usa key y code en código nuevo.",
  Keyboard: "Teclado",
  "Keys pressed so far: {count}": "Teclas pulsadas hasta ahora: {count}",
  "Event log": "Registro de eventos",
  "No events yet.": "Aún no hay eventos.",
  "Base {base}": "Base {base}",
  "Custom base": "Base personalizada",
  "Group digits": "Agrupar dígitos",
  "Uppercase letters": "Letras mayúsculas",
  "Not a valid number in base {base}.": "No es un número válido en base {base}.",
  "Two's complement": "Complemento a dos",
  "Bit width": "Ancho en bits",
  "{bits} bits": "{bits} bits",
  Signed: "Con signo",
  Unsigned: "Sin signo",
  "Does not fit in {bits} bits.": "No cabe en {bits} bits.",
  "Text as bytes": "Texto como bytes",
  "Bit length": "Longitud en bits",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Escribe un número en cualquier campo; los demás se actualizan al escribir. Se admiten números de cualquier tamaño.",
  "Not a valid semantic version.": "No es una versión semántica válida.",
  Major: "Mayor",
  Minor: "Menor",
  Patch: "Parche",
  Prerelease: "Prelanzamiento",
  "Build metadata": "Metadatos de compilación",
  "Loose parsing": "Análisis flexible",
  "Include prereleases in ranges": "Incluir prelanzamientos en rangos",
  "Next versions": "Siguientes versiones",
  "Prerelease identifier": "Identificador de prelanzamiento",
  Premajor: "Premayor",
  Preminor: "Premenor",
  Prepatch: "Preparche",
  Compare: "Comparar",
  "First version": "Primera versión",
  "Second version": "Segunda versión",
  "{first} is lower than {second}.": "{first} es menor que {second}.",
  "{first} is higher than {second}.": "{first} es mayor que {second}.",
  "{first} equals {second}.": "{first} es igual a {second}.",
  "They differ in: {part}.": "Difieren en: {part}.",
  "npm range": "Rango de npm",
  "Not a valid range.": "No es un rango válido.",
  Means: "Significa",
  Comparators: "Comparadores",
  "Lowest matching version": "Versión más baja que coincide",
  "any version": "cualquier versión",
  "at least {version}": "al menos {version}",
  "greater than {version}": "mayor que {version}",
  "lower than {version}": "menor que {version}",
  "at most {version}": "como máximo {version}",
  "exactly {version}": "exactamente {version}",
  "Versions to check": "Versiones que comprobar",
  "One version per line": "Una versión por línea",
  "Does not match": "No coincide",
  "Highest match: {version}": "Coincidencia más alta: {version}",
  "No version matches.": "Ninguna versión coincide.",
  Sort: "Ordenar",
  "Versions to sort": "Versiones que ordenar",
  Ascending: "Ascendente",
  Descending: "Descendente",
  Sorted: "Ordenadas",
  "Ignored lines that are not versions: {lines}": "Líneas ignoradas que no son versiones: {lines}",
  Parse: "Analizar",
  Build: "Construir",
  UTM: "UTM",
  Clean: "Limpiar",
  GitHub: "GitHub",
  "This is not a valid URL.": "No es una URL válida.",
  Protocol: "Protocolo",
  Host: "Host",
  Hostname: "Nombre de host",
  "Unicode hostname": "Nombre de host Unicode",
  Port: "Puerto",
  "Default ({port})": "Predeterminado ({port})",
  Path: "Ruta",
  Origin: "Origen",
  Fragment: "Fragmento",
  "Path segments": "Segmentos de la ruta",
  "Query parameters ({count})": "Parámetros de consulta ({count})",
  "No query parameters.": "No hay parámetros de consulta.",
  "Base URL (optional)": "URL base (opcional)",
  Parameters: "Parámetros",
  "Array style": "Estilo de arrays",
  "Repeat name (a=1&a=2)": "Repetir nombre (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Corchetes (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Índice (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Comas (a=1,2)",
  "Spaces as +": "Espacios como +",
  "Query string": "Cadena de consulta",
  "Full URL": "URL completa",
  "Website URL": "URL del sitio web",
  "Campaign source": "Fuente de la campaña",
  "Campaign medium": "Medio de la campaña",
  "Campaign name": "Nombre de la campaña",
  "Campaign term": "Término de la campaña",
  "Campaign content": "Contenido de la campaña",
  "Campaign ID": "ID de la campaña",
  Newsletter: "Boletín",
  "QR code": "Código QR",
  "Tagged URL": "URL etiquetada",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "Fuente, medio y campaña son los campos en los que se basan las herramientas de analítica.",
  "URLs to clean": "URL que limpiar",
  "One URL per line": "Una URL por línea",
  "Cleaned URLs": "URL limpias",
  "Removed {count} tracking parameters.": "Se quitaron {count} parámetros de seguimiento.",
  "Parameters to remove": "Parámetros que quitar",
  "Tap a parameter to keep it.": "Toca un parámetro para conservarlo.",
  "Also remove": "Quitar también",
  "Names separated by commas; end with * to match a prefix.":
    "Nombres separados por comas; termina con * para coincidir con un prefijo.",
  "GitHub link": "Enlace de GitHub",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Pega un enlace de GitHub a un repositorio, carpeta, archivo, raw o SSH.",
  Repository: "Repositorio",
  "Branch or ref": "Rama o referencia",
  "Default branch": "Rama predeterminada",
  "Repository page": "Página del repositorio",
  "Raw file": "Archivo raw",
  "File page": "Página del archivo",
  "Folder page": "Página de la carpeta",
  "Clone with HTTPS": "Clonar con HTTPS",
  "Clone with SSH": "Clonar con SSH",
  "Clone command": "Comando de clonado",
  "jsDelivr CDN": "CDN jsDelivr",
  "User agent": "Agente de usuario",
  "Paste a User-Agent header": "Pega un encabezado User-Agent",
  "Use this browser": "Usar este navegador",
  Samples: "Ejemplos",
  Browser: "Navegador",
  Engine: "Motor",
  "Operating system": "Sistema operativo",
  Device: "Dispositivo",
  "Device type": "Tipo de dispositivo",
  Vendor: "Fabricante",
  Model: "Modelo",
  Desktop: "Escritorio",
  Mobile: "Móvil",
  Tablet: "Tableta",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Desconocido",
  "Bot or script": "Bot o script",
  "Likely a person's browser": "Probablemente el navegador de una persona",
  "Unnamed crawler": "Rastreador sin nombre",
  "Client hints": "Client hints",
  Brands: "Marcas",
  Platform: "Plataforma",
  "Platform version": "Versión de la plataforma",
  Architecture: "Arquitectura",
  Bitness: "Bits",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "Las client hints describen solo este navegador y las proporciona el propio navegador, no el texto de arriba.",
  "This browser does not provide User-Agent Client Hints.":
    "Este navegador no proporciona User-Agent Client Hints.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "La detección de bots busca nombres de rastreadores conocidos y palabras clave comunes, así que tómala como una pista.",
};
