import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "Permissões",
  Owner: "Proprietário",
  Group: "Grupo",
  Others: "Outros",
  Read: "Leitura",
  Write: "Gravação",
  Execute: "Execução",
  "Special bits": "Bits especiais",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "Octal",
  Symbolic: "Simbólico",
  "Not a valid mode.": "Modo inválido.",
  Command: "Comando",
  "File or folder": "Arquivo ou pasta",
  "Apply to folder contents (-R)": "Aplicar ao conteúdo da pasta (-R)",
  "Octal command": "Comando octal",
  "Symbolic command": "Comando simbólico",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "O proprietário lê e grava; os demais leem. Comum para arquivos.",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "O proprietário tem acesso total; os demais leem e executam. Comum para programas e pastas.",
  "Only the owner reads and writes. For private files.":
    "Só o proprietário lê e grava. Para arquivos privados.",
  "Only the owner has access. For private folders and scripts.":
    "Só o proprietário tem acesso. Para pastas e scripts privados.",
  "Only the owner can read. For keys and secrets.":
    "Só o proprietário pode ler. Para chaves e segredos.",
  "Owner and group read and write; others read. For shared project files.":
    "Proprietário e grupo leem e gravam; os demais leem. Para arquivos de projeto compartilhados.",
  "Everyone can read, write, and run. Avoid this.":
    "Todos podem ler, gravar e executar. Evite isso.",
  "Anyone on the system can change this file.":
    "Qualquer pessoa no sistema pode alterar este arquivo.",
  Umask: "Umask",
  "New files": "Novos arquivos",
  "New folders": "Novas pastas",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "A umask remove permissões dos padrões: 666 para arquivos e 777 para pastas.",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "Setuid executa um programa como seu proprietário, setgid como seu grupo, e o sticky bit permite que só os proprietários apaguem arquivos em uma pasta compartilhada.",
  Editor: "Editor",
  Run: "Executar",
  "Auto-run": "Execução automática",
  Template: "Modelo",
  Blank: "Em branco",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "Console",
  "No console output yet.": "Ainda não há saída no console.",
  "Preview of your code": "Prévia do seu código",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "Executar atualiza a prévia; com a execução automática, ela é atualizada logo depois que você para de digitar.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "O código roda em um quadro isolado que não acessa a rede, esta página nem seus dados.",
  Code: "Código",
  "Paste or type code": "Cole ou digite o código",
  Language: "Linguagem",
  "Auto-detect": "Detectar automaticamente",
  "Auto-detect ({language})": "Detectar automaticamente ({language})",
  Theme: "Tema",
  Daylight: "Dia",
  Paper: "Papel",
  Midnight: "Meia-noite",
  Ocean: "Oceano",
  Ember: "Brasa",
  Forest: "Floresta",
  "Font size": "Tamanho da fonte",
  "Line numbers": "Números de linha",
  "Window controls": "Controles da janela",
  Title: "Título",
  Optional: "Opcional",
  Layout: "Layout",
  "Fixed width": "Largura fixa",
  Gradient: "Gradiente",
  "Solid color": "Cor sólida",
  Transparent: "Transparente",
  Colors: "Cores",
  Sunset: "Pôr do sol",
  Grape: "Uva",
  Mint: "Menta",
  Peach: "Pêssego",
  Slate: "Ardósia",
  "Download PNG": "Baixar PNG",
  "Download SVG": "Baixar SVG",
  "Copy image": "Copiar imagem",
  "Could not copy the image.": "Não foi possível copiar a imagem.",
  "Image of the code": "Imagem do código",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "O PNG é desenhado com o dobro do tamanho exibido para o texto ficar nítido. O código só é desenhado, nunca executado.",
  Search: "Buscar",
  Cancel: "Cancelar",
  "Clear text": "Limpar texto",
  Section: "Seção",
  "Status codes": "Códigos de status",
  Headers: "Cabeçalhos",
  "MIME types": "Tipos MIME",
  ASCII: "ASCII",
  Git: "Git",
  Request: "Requisição",
  Response: "Resposta",
  Caching: "Cache",
  Security: "Segurança",
  CORS: "CORS",
  Retryable: "Pode ser repetida",
  "Cacheable by default": "Armazenável em cache por padrão",
  Example: "Exemplo",
  Extension: "Extensão",
  Hex: "Hex",
  HTML: "HTML",
  Delete: "Delete",
  "No results for “{query}”.": "Nenhum resultado para “{query}”.",
  "Showing the first {count} matches. Search to narrow the list.":
    "Mostrando as primeiras {count} correspondências. Busque para filtrar a lista.",
  Informational: "Informativo",
  Success: "Sucesso",
  Redirection: "Redirecionamento",
  "Client error": "Erro do cliente",
  "Server error": "Erro do servidor",
  "The server received the request headers and the client may send the body.":
    "O servidor recebeu os cabeçalhos e o cliente pode enviar o corpo.",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "O servidor está mudando para o protocolo pedido pelo cliente, como WebSocket.",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV: o servidor aceitou a requisição, mas ainda não a concluiu.",
  "Preliminary headers, such as preload links, sent before the final response.":
    "Cabeçalhos preliminares, como links de preload, enviados antes da resposta final.",
  "The request succeeded and the body holds the result.":
    "A requisição foi bem-sucedida e o corpo contém o resultado.",
  "A new resource was created, usually at the URL in the Location header.":
    "Um novo recurso foi criado, normalmente na URL do cabeçalho Location.",
  "The request was queued for processing that has not finished.":
    "A requisição entrou na fila para um processamento que ainda não terminou.",
  "A proxy modified the origin server's successful response.":
    "Um proxy modificou a resposta bem-sucedida do servidor de origem.",
  "The request succeeded and there is no body, common after updates or deletes.":
    "A requisição foi bem-sucedida e não há corpo, comum após atualizações ou exclusões.",
  "The request succeeded and the client should reset the form or view.":
    "A requisição foi bem-sucedida e o cliente deve redefinir o formulário ou a visualização.",
  "The body holds only the byte ranges the Range header asked for.":
    "O corpo contém apenas os intervalos de bytes pedidos no cabeçalho Range.",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV: o corpo informa um status separado para cada um de vários recursos.",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV: os membros deste vínculo já foram listados antes na resposta.",
  "The response is the result of instance manipulations, such as a delta update.":
    "A resposta é o resultado de manipulações de instância, como uma atualização delta.",
  "Several representations are available and the client may choose one.":
    "Há várias representações disponíveis e o cliente pode escolher uma.",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "O recurso tem uma nova URL permanente; os clientes podem trocar POST por GET.",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "O recurso está temporariamente em outra URL; os clientes podem trocar POST por GET.",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "Busque o resultado em outra URL com GET, normalmente após um POST de formulário.",
  "The cached copy is still valid, so no body is sent.":
    "A cópia em cache ainda é válida, então nenhum corpo é enviado.",
  "Deprecated: the resource had to be accessed through a proxy.":
    "Obsoleto: o recurso precisava ser acessado por um proxy.",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "O recurso está temporariamente em outra URL; repita o mesmo método e corpo.",
  "The resource has a new permanent URL; repeat the same method and body.":
    "O recurso tem uma nova URL permanente; repita o mesmo método e corpo.",
  "The request is malformed, such as invalid syntax or parameters.":
    "A requisição está malformada, por exemplo com sintaxe ou parâmetros inválidos.",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "A autenticação está ausente ou é inválida; veja o cabeçalho WWW-Authenticate.",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "Reservado para fluxos de pagamento; algumas APIs o usam para limites de cobrança.",
  "The server understood the request but refuses it, even with credentials.":
    "O servidor entendeu a requisição, mas a recusa, mesmo com credenciais.",
  "Nothing exists at this URL, or the server hides that it does.":
    "Não existe nada nesta URL, ou o servidor esconde que existe.",
  "The resource does not support this method; the Allow header lists those it does.":
    "O recurso não aceita este método; o cabeçalho Allow lista os aceitos.",
  "No representation matches the request's Accept headers.":
    "Nenhuma representação corresponde aos cabeçalhos Accept da requisição.",
  "The client must authenticate with the proxy first.":
    "O cliente precisa se autenticar primeiro no proxy.",
  "The server gave up waiting for the client to finish sending the request.":
    "O servidor desistiu de esperar o cliente terminar de enviar a requisição.",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "A requisição conflita com o estado atual do recurso, como um conflito de edição.",
  "The resource was removed on purpose and will not come back.":
    "O recurso foi removido de propósito e não vai voltar.",
  "The request needs a Content-Length header.":
    "A requisição precisa de um cabeçalho Content-Length.",
  "A conditional header such as If-Match did not hold.":
    "Um cabeçalho condicional como If-Match não foi atendido.",
  "The request body is larger than the server accepts.":
    "O corpo da requisição é maior do que o servidor aceita.",
  "The URL is longer than the server will process.":
    "A URL é mais longa do que o servidor processa.",
  "The server does not accept the body's Content-Type.":
    "O servidor não aceita o Content-Type do corpo.",
  "The requested byte range lies outside the resource.":
    "O intervalo de bytes pedido está fora do recurso.",
  "The server cannot meet the request's Expect header.":
    "O servidor não consegue atender ao cabeçalho Expect da requisição.",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "Um código nascido de uma piada de 1º de abril que alguns servidores usam para recusar requisições de brincadeira.",
  "The request reached a server that cannot answer for this host.":
    "A requisição chegou a um servidor que não pode responder por este host.",
  "The body is well-formed but fails validation.":
    "O corpo está bem formado, mas não passa na validação.",
  "WebDAV: the resource is locked.": "WebDAV: o recurso está bloqueado.",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV: a requisição falhou porque uma requisição anterior falhou.",
  "The server will not process a request that might be replayed from TLS early data.":
    "O servidor não processará uma requisição que possa ser repetida a partir de early data do TLS.",
  "The client must switch to another protocol named in the Upgrade header.":
    "O cliente precisa mudar para outro protocolo indicado no cabeçalho Upgrade.",
  "The server requires a conditional request to prevent lost updates.":
    "O servidor exige uma requisição condicional para evitar atualizações perdidas.",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "O cliente atingiu um limite de taxa; espere o tempo indicado em Retry-After.",
  "The headers, or a single header, are too large.":
    "Os cabeçalhos, ou um único cabeçalho, são grandes demais.",
  "The resource is blocked for legal reasons, such as a court order.":
    "O recurso está bloqueado por motivos legais, como uma ordem judicial.",
  "An unexpected error occurred on the server.": "Ocorreu um erro inesperado no servidor.",
  "The server does not support the functionality the request needs.":
    "O servidor não oferece a funcionalidade de que a requisição precisa.",
  "A gateway or proxy got an invalid response from the upstream server.":
    "Um gateway ou proxy recebeu uma resposta inválida do servidor upstream.",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "O servidor está sobrecarregado ou em manutenção; Retry-After pode indicar por quanto tempo.",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "Um gateway ou proxy não recebeu a tempo uma resposta do servidor upstream.",
  "The server does not support the request's HTTP version.":
    "O servidor não oferece a versão de HTTP da requisição.",
  "The server's content negotiation is misconfigured.":
    "A negociação de conteúdo do servidor está mal configurada.",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV: o servidor não consegue armazenar o que a requisição precisa.",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV: o servidor encontrou um loop infinito ao processar a requisição.",
  "The request needs further extensions to be fulfilled.":
    "A requisição precisa de outras extensões para ser atendida.",
  "The client must sign in to the network first, as on a captive portal.":
    "O cliente precisa entrar na rede primeiro, como em um portal cativo.",
  "Media types the client can handle, in order of preference.":
    "Tipos de mídia que o cliente aceita, em ordem de preferência.",
  "Compression formats the client understands.": "Formatos de compressão que o cliente entende.",
  "Languages the user prefers for the response.": "Idiomas que o usuário prefere para a resposta.",
  "Credentials that authenticate the client, such as a bearer token.":
    "Credenciais que autenticam o cliente, como um token bearer.",
  "The media type of the body, in requests and responses.":
    "O tipo de mídia do corpo, em requisições e respostas.",
  "The size of the body in bytes.": "O tamanho do corpo em bytes.",
  "Cookies the browser stored for this site.": "Cookies que o navegador salvou para este site.",
  "The host and port the request is for; required in HTTP/1.1.":
    "O host e a porta a que a requisição se destina; obrigatório no HTTP/1.1.",
  "Makes the request conditional on the ETag having changed.":
    "Torna a requisição condicional à mudança do ETag.",
  "Makes the request conditional on the resource changing after a date.":
    "Torna a requisição condicional à alteração do recurso após uma data.",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "O esquema, host e porta que iniciaram uma requisição cross-origin ou POST.",
  "The address of the page that linked to or requested the resource.":
    "O endereço da página que vinculou ou pediu o recurso.",
  "Identifies the client software making the request.":
    "Identifica o software cliente que faz a requisição.",
  "Asks for only part of the resource, by byte range.":
    "Pede apenas parte do recurso, por intervalo de bytes.",
  "Tells the server whether the request came from the same site or another one.":
    "Informa ao servidor se a requisição veio do mesmo site ou de outro.",
  "The client IP addresses a request passed through proxies for.":
    "Os IPs do cliente pelos quais uma requisição passou através de proxies.",
  "The compression applied to the body.": "A compressão aplicada ao corpo.",
  "Whether to show the body inline or download it, and its file name.":
    "Se o corpo deve ser exibido na página ou baixado, e o nome do arquivo.",
  "Where to go next after a redirect or a 201 Created.":
    "Para onde ir depois de um redirecionamento ou de um 201 Created.",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "Armazena um cookie no navegador, com escopo e duração.",
  "How long to wait before trying again, in seconds or as a date.":
    "Quanto esperar antes de tentar de novo, em segundos ou como data.",
  "How to authenticate, sent with 401 responses.": "Como se autenticar; enviado com respostas 401.",
  "The methods the resource supports.": "Os métodos aceitos pelo recurso.",
  "Which part of the resource a partial response holds.":
    "Qual parte do recurso uma resposta parcial contém.",
  "Related resources, such as preload hints or pagination links.":
    "Recursos relacionados, como dicas de preload ou links de paginação.",
  "The software that handled the request.": "O software que processou a requisição.",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "Regras de cache, como por quanto tempo uma resposta continua válida e quem pode armazená-la.",
  "An identifier for this version of the resource, used to revalidate caches.":
    "Um identificador desta versão do recurso, usado para revalidar caches.",
  "When the resource last changed, used to revalidate caches.":
    "Quando o recurso mudou pela última vez, usado para revalidar caches.",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "Uma data a partir da qual a resposta fica obsoleta; o max-age do Cache-Control tem prioridade.",
  "How many seconds the response has been in a shared cache.":
    "Há quantos segundos a resposta está em um cache compartilhado.",
  "Request headers that change the response, so caches keep separate copies.":
    "Cabeçalhos de requisição que mudam a resposta, para que os caches mantenham cópias separadas.",
  "Tells browsers to use only HTTPS for this host for a period.":
    "Diz aos navegadores para usar só HTTPS com este host por um período.",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "Limita de onde scripts, estilos, frames e outros recursos podem ser carregados.",
  "Stops browsers from guessing a different content type than the declared one.":
    "Impede que os navegadores adivinhem um tipo de conteúdo diferente do declarado.",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "Controla se outros sites podem exibir a página em um frame; o frame-ancestors do CSP o substitui.",
  "How much of the current URL to send in the Referer header.":
    "Quanto da URL atual enviar no cabeçalho Referer.",
  "Turns browser features such as the camera or geolocation on or off.":
    "Ativa ou desativa recursos do navegador, como a câmera ou a geolocalização.",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "Isola a janela da página das páginas cross-origin que ela abre ou que a abrem.",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "Exige que recursos incorporados permitam o carregamento, habilitando o isolamento cross-origin.",
  "Limits which sites may embed this resource.":
    "Limita quais sites podem incorporar este recurso.",
  "Which origin may read the response, or * for any.":
    "Qual origem pode ler a resposta, ou * para qualquer uma.",
  "Methods allowed for the actual request, sent in preflight responses.":
    "Métodos permitidos na requisição real, enviados em respostas de preflight.",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "Cabeçalhos permitidos na requisição real, enviados em respostas de preflight.",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Se a resposta pode ser lida quando a requisição inclui cookies ou credenciais.",
  "Response headers that scripts may read beyond the safe defaults.":
    "Cabeçalhos de resposta que scripts podem ler além dos seguros por padrão.",
  "How many seconds a preflight result may be cached.":
    "Por quantos segundos o resultado de um preflight pode ficar em cache.",
  "Sent in a preflight to say which method the actual request will use.":
    "Enviado em um preflight para dizer qual método a requisição real usará.",
  "Sent in a preflight to list the headers the actual request will send.":
    "Enviado em um preflight para listar os cabeçalhos que a requisição real enviará.",
  Null: "Nulo",
  "Start of Heading": "Início de cabeçalho",
  "Start of Text": "Início de texto",
  "End of Text": "Fim de texto",
  "End of Transmission": "Fim de transmissão",
  Enquiry: "Consulta",
  Acknowledge: "Confirmação",
  Bell: "Sino",
  Backspace: "Backspace",
  "Horizontal Tab": "Tabulação horizontal",
  "Line Feed": "Quebra de linha",
  "Vertical Tab": "Tabulação vertical",
  "Form Feed": "Avanço de página",
  "Carriage Return": "Retorno de carro",
  "Shift Out": "Shift Out",
  "Shift In": "Shift In",
  "Data Link Escape": "Escape de enlace de dados",
  "Device Control 1 (XON)": "Controle de dispositivo 1 (XON)",
  "Device Control 2": "Controle de dispositivo 2",
  "Device Control 3 (XOFF)": "Controle de dispositivo 3 (XOFF)",
  "Device Control 4": "Controle de dispositivo 4",
  "Negative Acknowledge": "Confirmação negativa",
  "Synchronous Idle": "Ocioso síncrono",
  "End of Transmission Block": "Fim de bloco de transmissão",
  "End of Medium": "Fim do meio",
  Substitute: "Substituto",
  Escape: "Escape",
  "File Separator": "Separador de arquivo",
  "Group Separator": "Separador de grupo",
  "Record Separator": "Separador de registro",
  "Unit Separator": "Separador de unidade",
  "Set up": "Configuração",
  "Stage and commit": "Preparar e fazer commit",
  Branches: "Branches",
  Remotes: "Remotos",
  History: "Histórico",
  "Stash and tags": "Stash e tags",
  Undo: "Desfazer",
  "Create a new repository in the current folder.": "Cria um novo repositório na pasta atual.",
  "Copy a remote repository to your machine.": "Copia um repositório remoto para sua máquina.",
  "Set the name recorded in your commits.": "Define o nome registrado nos seus commits.",
  "Set the email recorded in your commits.": "Define o e-mail registrado nos seus commits.",
  "Show changed, staged, and untracked files.":
    "Mostra arquivos alterados, preparados e não rastreados.",
  "Stage a file's changes for the next commit.":
    "Prepara as alterações de um arquivo para o próximo commit.",
  "Choose which changes to stage, piece by piece.":
    "Escolha quais alterações preparar, parte por parte.",
  "Record the staged changes with a message.":
    "Registra as alterações preparadas com uma mensagem.",
  "Show changes that are not staged yet.": "Mostra alterações que ainda não foram preparadas.",
  "Show changes that are staged for the next commit.":
    "Mostra alterações preparadas para o próximo commit.",
  "Stop tracking a file but keep it on disk.":
    "Para de rastrear um arquivo, mas o mantém no disco.",
  "List local branches.": "Lista as branches locais.",
  "Create a branch and switch to it.": "Cria uma branch e muda para ela.",
  "Switch to an existing branch.": "Muda para uma branch existente.",
  "Merge another branch into the current one.": "Mescla outra branch na atual.",
  "Replay your commits on top of another branch.": "Reaplica seus commits sobre outra branch.",
  "Apply one commit from elsewhere to the current branch.":
    "Aplica um commit de outro lugar à branch atual.",
  "Delete a branch that has been merged.": "Exclui uma branch já mesclada.",
  "List remotes and their URLs.": "Lista os remotos e suas URLs.",
  "Download new commits and branches without changing your work.":
    "Baixa novos commits e branches sem alterar seu trabalho.",
  "Fetch the remote branch and integrate it into the current one.":
    "Busca a branch remota e a integra à atual.",
  "Publish a branch and track it.": "Publica uma branch e passa a rastreá-la.",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "Sobrescreve a branch remota só se ninguém mais tiver feito push nela.",
  "Delete a branch on the remote.": "Exclui uma branch no remoto.",
  "Show history as a compact graph.": "Mostra o histórico como um grafo compacto.",
  "Show a commit's message and changes.": "Mostra a mensagem e as alterações de um commit.",
  "Show who last changed each line of a file.":
    "Mostra quem alterou por último cada linha de um arquivo.",
  "List every position HEAD has been at, including lost commits.":
    "Lista todas as posições em que o HEAD esteve, incluindo commits perdidos.",
  "Search history for the commit that introduced a bug.":
    "Procura no histórico o commit que introduziu um bug.",
  "Set aside uncommitted changes and clean the working tree.":
    "Guarda as alterações sem commit e limpa a árvore de trabalho.",
  "Reapply the most recent stash and remove it.": "Reaplica o stash mais recente e o remove.",
  "List saved stashes.": "Lista os stashes salvos.",
  "Tag the current commit.": "Cria uma tag no commit atual.",
  "Publish all local tags.": "Publica todas as tags locais.",
  "Discard unstaged changes to a file.": "Descarta as alterações não preparadas de um arquivo.",
  "Unstage a file but keep its changes.":
    "Tira um arquivo da preparação, mas mantém as alterações.",
  "Bring back a file as it was in an earlier commit.":
    "Restaura um arquivo como estava em um commit anterior.",
  "Add forgotten staged changes to the last commit.":
    "Adiciona ao último commit alterações preparadas que ficaram de fora.",
  "Rewrite the last commit's message.": "Reescreve a mensagem do último commit.",
  "Undo the last commit and keep its changes staged.":
    "Desfaz o último commit e mantém as alterações preparadas.",
  "Throw away the last commit and its changes.": "Descarta o último commit e suas alterações.",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "Cria um novo commit que desfaz um anterior, seguro em branches compartilhadas.",
  "Undo a merge or rebase that just finished.": "Desfaz um merge ou rebase que acabou de terminar.",
  "Go back to where HEAD was before the last change, using the reflog.":
    "Volta para onde o HEAD estava antes da última alteração, usando o reflog.",
  "Recover a deleted branch from a commit found in the reflog.":
    "Recupera uma branch excluída a partir de um commit encontrado no reflog.",
  "Delete untracked files and folders.": "Exclui arquivos e pastas não rastreados.",
  Commit: "Commit",
  Branch: "Branch",
  Templates: "Modelos",
  "Custom lines": "Linhas personalizadas",
  "One pattern per line": "Um padrão por linha",
  "Duplicate patterns are removed, keeping the first one.":
    "Padrões duplicados são removidos, mantendo o primeiro.",
  "Choose templates or add your own lines.": "Escolha modelos ou adicione suas próprias linhas.",
  "Commit type": "Tipo de commit",
  "Short description": "Descrição curta",
  "add login form": "add login form",
  Body: "Corpo",
  "Explain what changed and why.": "Explique o que mudou e por quê.",
  "Breaking change": "Mudança incompatível",
  "What breaks and how to migrate": "O que quebra e como migrar",
  Issues: "Issues",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "Mensagem do commit",
  "Header: {count} of 72 characters": "Cabeçalho: {count} de 72 caracteres",
  "Looks good.": "Tudo certo.",
  "Add a short description.": "Adicione uma descrição curta.",
  "Keep the header under 72 characters.": "Mantenha o cabeçalho com menos de 72 caracteres.",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "Use o imperativo, como “add” em vez de “added” ou “adds”.",
  "Start the description with a lowercase letter.": "Comece a descrição com letra minúscula.",
  "Leave out the period at the end of the description.": "Omita o ponto final da descrição.",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "Use no escopo apenas letras, números, pontos, barras, hifens e sublinhados.",
  "A new feature": "Uma nova funcionalidade",
  "A bug fix": "Uma correção de bug",
  "Documentation only": "Apenas documentação",
  "Formatting that does not change behavior": "Formatação que não altera o comportamento",
  "A code change that is neither a fix nor a feature":
    "Uma alteração de código que não corrige bugs nem adiciona funcionalidades",
  "A performance improvement": "Uma melhoria de desempenho",
  "Adding or fixing tests": "Adição ou correção de testes",
  "Build system or dependencies": "Sistema de build ou dependências",
  "Continuous integration": "Integração contínua",
  "Maintenance that does not touch source or tests":
    "Manutenção que não mexe no código-fonte nem nos testes",
  "Reverts an earlier commit": "Reverte um commit anterior",
  Ticket: "Ticket",
  "ABC-123": "ABC-123",
  Description: "Descrição",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "Hífen",
  Underscore: "Sublinhado",
  "Maximum length": "Tamanho máximo",
  "Branch name": "Nome da branch",
  "Import cURL": "Importar cURL",
  "Paste a cURL command": "Cole um comando cURL",
  Import: "Importar",
  "This cURL command could not be read: {error}": "Não foi possível ler este comando cURL: {error}",
  "Imported the cURL command.": "Comando cURL importado.",
  Method: "Método",
  Send: "Enviar",
  "Sending…": "Enviando…",
  Params: "Parâmetros",
  Auth: "Auth",
  Value: "Valor",
  Enabled: "Ativado",
  "Add parameter": "Adicionar parâmetro",
  "Add header": "Adicionar cabeçalho",
  "Add field": "Adicionar campo",
  "Query parameters": "Parâmetros de consulta",
  "Request headers": "Cabeçalhos da requisição",
  Authentication: "Autenticação",
  Basic: "Basic",
  "Bearer token": "Token bearer",
  Username: "Usuário",
  Password: "Senha",
  "Body type": "Tipo de corpo",
  JSON: "JSON",
  "Form URL-encoded": "Formulário URL-encoded",
  "Multipart form": "Formulário multipart",
  "Raw text": "Texto simples",
  "Form fields": "Campos do formulário",
  "This is not valid JSON; it will be sent as written.":
    "Não é um JSON válido; será enviado como está.",
  "Set the Content-Type header for raw bodies.":
    "Defina o cabeçalho Content-Type para corpos de texto simples.",
  Status: "Status",
  Time: "Tempo",
  Pretty: "Formatado",
  Raw: "Bruto",
  "Redirected to {url}": "Redirecionado para {url}",
  "The response is longer than shown; only the first part is displayed.":
    "A resposta é maior do que o exibido; só a primeira parte aparece.",
  "This response is binary and cannot be shown as text.":
    "Esta resposta é binária e não pode ser exibida como texto.",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "A requisição falhou. O servidor pode não permitir requisições de outros sites (CORS) ou não pôde ser alcançado.",
  "The request timed out or was canceled.": "A requisição expirou ou foi cancelada.",
  "Enter a URL that starts with http:// or https://.":
    "Digite uma URL que comece com http:// ou https://.",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "Enviar faz a requisição diretamente do seu navegador para este servidor, sem cookies. Nada mais sai do seu dispositivo.",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "Os navegadores só conseguem ler respostas de servidores que permitem requisições cross-origin (CORS). Se o envio falhar, copie o código e execute-o fora do navegador.",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "Os navegadores ignoram alguns cabeçalhos, como Cookie, Host e User-Agent, ao enviar de uma página web.",
  Subnet: "Sub-rede",
  Range: "Intervalo",
  IPv6: "IPv6",
  Convert: "Converter",
  "Address and prefix": "Endereço e prefixo",
  "Prefix length": "Tamanho do prefixo",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "Digite um endereço IPv4 com prefixo ou máscara, como 192.168.1.10/24.",
  Network: "Rede",
  Netmask: "Máscara de rede",
  "Wildcard mask": "Máscara curinga",
  Broadcast: "Broadcast",
  "First usable host": "Primeiro host utilizável",
  "Last usable host": "Último host utilizável",
  "Usable hosts": "Hosts utilizáveis",
  "Total addresses": "Total de endereços",
  "Netmask in binary": "Máscara de rede em binário",
  "Address in binary": "Endereço em binário",
  Class: "Classe",
  "Address type": "Tipo de endereço",
  "Network to split": "Rede a dividir",
  "Split by": "Dividir por",
  "Number of subnets": "Número de sub-redes",
  "Hosts per subnet": "Hosts por sub-rede",
  Count: "Quantidade",
  "{count} subnets of /{prefix}": "{count} sub-redes /{prefix}",
  "Showing the first {count}.": "Mostrando as primeiras {count}.",
  "The new prefix must be between the network's prefix and /32.":
    "O novo prefixo deve estar entre o prefixo da rede e /32.",
  "First address": "Primeiro endereço",
  "Last address": "Último endereço",
  "Enter two IPv4 addresses with the first not after the last.":
    "Digite dois endereços IPv4, sem que o primeiro venha depois do último.",
  "{count} CIDR blocks cover this range.": "{count} blocos CIDR cobrem este intervalo.",
  "CIDR blocks": "Blocos CIDR",
  "IPv6 address and prefix": "Endereço IPv6 e prefixo",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "Digite um endereço IPv6, opcionalmente com um prefixo como /64.",
  Compressed: "Compactado",
  Expanded: "Expandido",
  "First address in prefix": "Primeiro endereço do prefixo",
  "Last address in prefix": "Último endereço do prefixo",
  "Addresses in prefix": "Endereços no prefixo",
  "Embedded IPv4": "IPv4 incorporado",
  "Reverse DNS name": "Nome DNS reverso",
  "As an integer": "Como inteiro",
  "IPv4 address in any format": "Endereço IPv4 em qualquer formato",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "Digite um endereço IPv4 em decimal com pontos, inteiro, hexadecimal, binário, octal ou IPv6 mapeado para IPv4.",
  "Dotted decimal": "Decimal com pontos",
  Integer: "Inteiro",
  "Dotted hexadecimal": "Hexadecimal com pontos",
  "Dotted octal": "Octal com pontos",
  "IPv4-mapped IPv6": "IPv6 mapeado para IPv4",
  "IPv4-mapped IPv6 (hex)": "IPv6 mapeado para IPv4 (hex)",
  Public: "Público",
  Private: "Privado",
  "Shared address space (CGNAT)": "Espaço de endereços compartilhado (CGNAT)",
  Loopback: "Loopback",
  "Link-local": "Link-local",
  Documentation: "Documentação",
  Benchmarking: "Benchmarking",
  Multicast: "Multicast",
  Reserved: "Reservado",
  "This network": "Esta rede",
  Unspecified: "Não especificado",
  "IPv4-mapped": "Mapeado para IPv4",
  "IPv4/IPv6 translation (NAT64)": "Tradução IPv4/IPv6 (NAT64)",
  Discard: "Descarte",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "Local único (ULA)",
  "Site-local (deprecated)": "Site-local (obsoleto)",
  "Global unicast": "Unicast global",
  Yes: "Sim",
  No: "Não",
  "Keyboard capture area": "Área de captura do teclado",
  "Click here, then press keys.": "Clique aqui e pressione teclas.",
  "Press any key": "Pressione qualquer tecla",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab tira o foco da área. Alguns atalhos do navegador e do sistema não podem ser capturados.",
  "Last event": "Último evento",
  Key: "Tecla",
  Location: "Posição",
  Standard: "Padrão",
  Left: "Esquerda",
  Right: "Direita",
  Numpad: "Teclado numérico",
  Modifiers: "Modificadores",
  Repeat: "Repetição",
  Composing: "Composição",
  Shortcut: "Atalho",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode e which estão obsoletos; use key e code em código novo.",
  Keyboard: "Teclado",
  "Keys pressed so far: {count}": "Teclas pressionadas até agora: {count}",
  "Event log": "Registro de eventos",
  "No events yet.": "Ainda não há eventos.",
  "Base {base}": "Base {base}",
  "Custom base": "Base personalizada",
  "Group digits": "Agrupar dígitos",
  "Uppercase letters": "Letras maiúsculas",
  "Not a valid number in base {base}.": "Número inválido na base {base}.",
  "Two's complement": "Complemento de dois",
  "Bit width": "Largura em bits",
  "{bits} bits": "{bits} bits",
  Signed: "Com sinal",
  Unsigned: "Sem sinal",
  "Does not fit in {bits} bits.": "Não cabe em {bits} bits.",
  "Text as bytes": "Texto como bytes",
  "Bit length": "Tamanho em bits",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "Digite um número em qualquer campo; os outros são atualizados enquanto você digita. Números de qualquer tamanho são aceitos.",
  "Not a valid semantic version.": "Versão semântica inválida.",
  Major: "Major",
  Minor: "Minor",
  Patch: "Patch",
  Prerelease: "Pré-lançamento",
  "Build metadata": "Metadados de build",
  "Loose parsing": "Análise flexível",
  "Include prereleases in ranges": "Incluir pré-lançamentos nos intervalos",
  "Next versions": "Próximas versões",
  "Prerelease identifier": "Identificador de pré-lançamento",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "Comparar",
  "First version": "Primeira versão",
  "Second version": "Segunda versão",
  "{first} is lower than {second}.": "{first} é menor que {second}.",
  "{first} is higher than {second}.": "{first} é maior que {second}.",
  "{first} equals {second}.": "{first} é igual a {second}.",
  "They differ in: {part}.": "Diferem em: {part}.",
  "npm range": "Intervalo npm",
  "Not a valid range.": "Intervalo inválido.",
  Means: "Significa",
  Comparators: "Comparadores",
  "Lowest matching version": "Menor versão correspondente",
  "any version": "qualquer versão",
  "at least {version}": "pelo menos {version}",
  "greater than {version}": "maior que {version}",
  "lower than {version}": "menor que {version}",
  "at most {version}": "no máximo {version}",
  "exactly {version}": "exatamente {version}",
  "Versions to check": "Versões a verificar",
  "One version per line": "Uma versão por linha",
  "Does not match": "Não corresponde",
  "Highest match: {version}": "Maior correspondência: {version}",
  "No version matches.": "Nenhuma versão corresponde.",
  Sort: "Ordenar",
  "Versions to sort": "Versões a ordenar",
  Ascending: "Crescente",
  Descending: "Decrescente",
  Sorted: "Ordenadas",
  "Ignored lines that are not versions: {lines}": "Linhas ignoradas que não são versões: {lines}",
  Parse: "Analisar",
  Build: "Montar",
  UTM: "UTM",
  Clean: "Limpar",
  GitHub: "GitHub",
  "This is not a valid URL.": "Esta não é uma URL válida.",
  Protocol: "Protocolo",
  Host: "Host",
  Hostname: "Nome do host",
  "Unicode hostname": "Nome do host em Unicode",
  Port: "Porta",
  "Default ({port})": "Padrão ({port})",
  Path: "Caminho",
  Origin: "Origem",
  Fragment: "Fragmento",
  "Path segments": "Segmentos do caminho",
  "Query parameters ({count})": "Parâmetros de consulta ({count})",
  "No query parameters.": "Nenhum parâmetro de consulta.",
  "Base URL (optional)": "URL base (opcional)",
  Parameters: "Parâmetros",
  "Array style": "Estilo de arrays",
  "Repeat name (a=1&a=2)": "Repetir nome (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "Colchetes (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "Índice (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "Vírgula (a=1,2)",
  "Spaces as +": "Espaços como +",
  "Query string": "String de consulta",
  "Full URL": "URL completa",
  "Website URL": "URL do site",
  "Campaign source": "Origem da campanha",
  "Campaign medium": "Mídia da campanha",
  "Campaign name": "Nome da campanha",
  "Campaign term": "Termo da campanha",
  "Campaign content": "Conteúdo da campanha",
  "Campaign ID": "ID da campanha",
  Newsletter: "Newsletter",
  "QR code": "QR code",
  "Tagged URL": "URL com tags",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "Origem, mídia e campanha são os campos em que as ferramentas de análise se baseiam.",
  "URLs to clean": "URLs a limpar",
  "One URL per line": "Uma URL por linha",
  "Cleaned URLs": "URLs limpas",
  "Removed {count} tracking parameters.": "{count} parâmetros de rastreamento removidos.",
  "Parameters to remove": "Parâmetros a remover",
  "Tap a parameter to keep it.": "Toque em um parâmetro para mantê-lo.",
  "Also remove": "Remover também",
  "Names separated by commas; end with * to match a prefix.":
    "Nomes separados por vírgulas; termine com * para corresponder a um prefixo.",
  "GitHub link": "Link do GitHub",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "Cole um link do GitHub para um repositório, pasta, arquivo, arquivo raw ou SSH.",
  Repository: "Repositório",
  "Branch or ref": "Branch ou ref",
  "Default branch": "Branch padrão",
  "Repository page": "Página do repositório",
  "Raw file": "Arquivo raw",
  "File page": "Página do arquivo",
  "Folder page": "Página da pasta",
  "Clone with HTTPS": "Clonar com HTTPS",
  "Clone with SSH": "Clonar com SSH",
  "Clone command": "Comando de clone",
  "jsDelivr CDN": "CDN jsDelivr",
  "User agent": "User agent",
  "Paste a User-Agent header": "Cole um cabeçalho User-Agent",
  "Use this browser": "Usar este navegador",
  Samples: "Exemplos",
  Browser: "Navegador",
  Engine: "Motor",
  "Operating system": "Sistema operacional",
  Device: "Dispositivo",
  "Device type": "Tipo de dispositivo",
  Vendor: "Fabricante",
  Model: "Modelo",
  Desktop: "Desktop",
  Mobile: "Celular",
  Tablet: "Tablet",
  TV: "TV",
  Bot: "Bot",
  Unknown: "Desconhecido",
  "Bot or script": "Bot ou script",
  "Likely a person's browser": "Provavelmente o navegador de uma pessoa",
  "Unnamed crawler": "Rastreador sem nome",
  "Client hints": "Client hints",
  Brands: "Marcas",
  Platform: "Plataforma",
  "Platform version": "Versão da plataforma",
  Architecture: "Arquitetura",
  Bitness: "Bits",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "As client hints descrevem apenas este navegador e vêm do próprio navegador, não do texto acima.",
  "This browser does not provide User-Agent Client Hints.":
    "Este navegador não fornece User-Agent Client Hints.",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "A detecção de bots procura nomes de rastreadores conhecidos e palavras-chave comuns, então trate-a como uma pista.",
};
