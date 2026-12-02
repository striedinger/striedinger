import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  Permissions: "権限",
  Owner: "所有者",
  Group: "グループ",
  Others: "その他",
  Read: "読み取り",
  Write: "書き込み",
  Execute: "実行",
  "Special bits": "特殊ビット",
  Setuid: "Setuid",
  Setgid: "Setgid",
  Sticky: "Sticky",
  Octal: "8進数",
  Symbolic: "シンボリック",
  "Not a valid mode.": "有効なモードではありません。",
  Command: "コマンド",
  "File or folder": "ファイルまたはフォルダ",
  "Apply to folder contents (-R)": "フォルダの中身にも適用 (-R)",
  "Octal command": "8進数のコマンド",
  "Symbolic command": "シンボリックのコマンド",
  "Owner reads and writes; everyone else reads. Typical for files.":
    "所有者は読み書き、ほかは読み取りのみ。ファイルで一般的です。",
  "Owner has full access; everyone else reads and runs. Typical for programs and folders.":
    "所有者はすべて可能、ほかは読み取りと実行。プログラムやフォルダで一般的です。",
  "Only the owner reads and writes. For private files.":
    "所有者だけが読み書きできます。非公開のファイル向け。",
  "Only the owner has access. For private folders and scripts.":
    "所有者だけがアクセスできます。非公開のフォルダやスクリプト向け。",
  "Only the owner can read. For keys and secrets.":
    "所有者だけが読み取れます。鍵やシークレット向け。",
  "Owner and group read and write; others read. For shared project files.":
    "所有者とグループは読み書き、ほかは読み取り。共有プロジェクトのファイル向け。",
  "Everyone can read, write, and run. Avoid this.":
    "誰でも読み書き・実行できます。避けてください。",
  "Anyone on the system can change this file.": "システム上の誰でもこのファイルを変更できます。",
  Umask: "umask",
  "New files": "新しいファイル",
  "New folders": "新しいフォルダ",
  "The umask removes permissions from the defaults: 666 for files and 777 for folders.":
    "umask はデフォルトから権限を取り除きます。ファイルは 666、フォルダは 777 が基準です。",
  "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder.":
    "setuid はプログラムを所有者として、setgid はそのグループとして実行し、sticky ビットは共有フォルダ内のファイルを所有者だけが削除できるようにします。",
  Editor: "エディタ",
  Run: "実行",
  "Auto-run": "自動実行",
  Template: "テンプレート",
  Blank: "空白",
  Flexbox: "Flexbox",
  Canvas: "Canvas",
  Console: "コンソール",
  "No console output yet.": "コンソール出力はまだありません。",
  "Preview of your code": "コードのプレビュー",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.":
    "「実行」でプレビューを更新します。自動実行がオンなら、入力をやめて少しすると更新されます。",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.":
    "コードはサンドボックス化されたフレームで実行され、ネットワーク、このページ、あなたのデータにはアクセスできません。",
  Code: "コード",
  "Paste or type code": "コードを貼り付けるか入力",
  Language: "言語",
  "Auto-detect": "自動検出",
  "Auto-detect ({language})": "自動検出（{language}）",
  Theme: "テーマ",
  Daylight: "デイライト",
  Paper: "ペーパー",
  Midnight: "ミッドナイト",
  Ocean: "オーシャン",
  Ember: "エンバー",
  Forest: "フォレスト",
  "Font size": "フォントサイズ",
  "Line numbers": "行番号",
  "Window controls": "ウインドウボタン",
  Title: "タイトル",
  Optional: "任意",
  Layout: "レイアウト",
  "Fixed width": "固定幅",
  Gradient: "グラデーション",
  "Solid color": "単色",
  Transparent: "透明",
  Colors: "カラー",
  Sunset: "サンセット",
  Grape: "グレープ",
  Mint: "ミント",
  Peach: "ピーチ",
  Slate: "スレート",
  "Download PNG": "PNG をダウンロード",
  "Download SVG": "SVG をダウンロード",
  "Copy image": "画像をコピー",
  "Could not copy the image.": "画像をコピーできませんでした。",
  "Image of the code": "コードの画像",
  "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run.":
    "PNG は文字がくっきり見えるよう表示サイズの 2 倍で描画されます。コードは描画されるだけで、実行されることはありません。",
  Search: "検索",
  Cancel: "キャンセル",
  "Clear text": "テキストを消去",
  Section: "セクション",
  "Status codes": "ステータスコード",
  Headers: "ヘッダ",
  "MIME types": "MIME タイプ",
  ASCII: "ASCII",
  Git: "Git",
  Request: "リクエスト",
  Response: "レスポンス",
  Caching: "キャッシュ",
  Security: "セキュリティ",
  CORS: "CORS",
  Retryable: "再試行可",
  "Cacheable by default": "デフォルトでキャッシュ可能",
  Example: "例",
  Extension: "拡張子",
  Hex: "16進数",
  HTML: "HTML",
  Delete: "削除",
  "No results for “{query}”.": "「{query}」に一致する結果はありません。",
  "Showing the first {count} matches. Search to narrow the list.":
    "最初の {count} 件を表示しています。検索して絞り込んでください。",
  Informational: "情報",
  Success: "成功",
  Redirection: "リダイレクト",
  "Client error": "クライアントエラー",
  "Server error": "サーバエラー",
  "The server received the request headers and the client may send the body.":
    "サーバはリクエストヘッダを受け取り、クライアントは本文を送信できます。",
  "The server is switching to the protocol the client asked for, such as WebSocket.":
    "サーバはクライアントが求めたプロトコル（WebSocket など）に切り替えています。",
  "WebDAV: the server accepted the request but has not finished it yet.":
    "WebDAV：サーバはリクエストを受け付けましたが、まだ処理を終えていません。",
  "Preliminary headers, such as preload links, sent before the final response.":
    "最終レスポンスの前に送られる予備のヘッダ（プリロードリンクなど）。",
  "The request succeeded and the body holds the result.":
    "リクエストは成功し、本文に結果が含まれています。",
  "A new resource was created, usually at the URL in the Location header.":
    "新しいリソースが作成されました。通常は Location ヘッダの URL にあります。",
  "The request was queued for processing that has not finished.":
    "リクエストはキューに入り、処理はまだ終わっていません。",
  "A proxy modified the origin server's successful response.":
    "プロキシがオリジンサーバの成功レスポンスを変更しました。",
  "The request succeeded and there is no body, common after updates or deletes.":
    "リクエストは成功し、本文はありません。更新や削除の後によく使われます。",
  "The request succeeded and the client should reset the form or view.":
    "リクエストは成功し、クライアントはフォームや表示をリセットする必要があります。",
  "The body holds only the byte ranges the Range header asked for.":
    "本文には Range ヘッダで求められたバイト範囲だけが含まれます。",
  "WebDAV: the body reports a separate status for each of several resources.":
    "WebDAV：本文は複数のリソースそれぞれのステータスを報告します。",
  "WebDAV: members of this binding were already listed earlier in the response.":
    "WebDAV：このバインディングのメンバーはレスポンスの前のほうで既に列挙されています。",
  "The response is the result of instance manipulations, such as a delta update.":
    "レスポンスはインスタンス操作（差分更新など）の結果です。",
  "Several representations are available and the client may choose one.":
    "複数の表現があり、クライアントはその中から選べます。",
  "The resource has a new permanent URL; clients may change POST to GET.":
    "リソースには新しい恒久的な URL があります。クライアントは POST を GET に変えることがあります。",
  "The resource is temporarily at another URL; clients may change POST to GET.":
    "リソースは一時的に別の URL にあります。クライアントは POST を GET に変えることがあります。",
  "Fetch the result from another URL with GET, typically after a form POST.":
    "別の URL から GET で結果を取得します。通常はフォームの POST の後に使われます。",
  "The cached copy is still valid, so no body is sent.":
    "キャッシュ済みのコピーがまだ有効なため、本文は送られません。",
  "Deprecated: the resource had to be accessed through a proxy.":
    "非推奨：リソースにはプロキシ経由でアクセスする必要がありました。",
  "The resource is temporarily at another URL; repeat the same method and body.":
    "リソースは一時的に別の URL にあります。同じメソッドと本文で再送してください。",
  "The resource has a new permanent URL; repeat the same method and body.":
    "リソースには新しい恒久的な URL があります。同じメソッドと本文で再送してください。",
  "The request is malformed, such as invalid syntax or parameters.":
    "リクエストの形式が不正です（構文やパラメータが無効など）。",
  "Authentication is missing or invalid; see the WWW-Authenticate header.":
    "認証情報がないか無効です。WWW-Authenticate ヘッダを確認してください。",
  "Reserved for payment flows; some APIs use it for billing limits.":
    "支払いフロー用に予約されています。課金上限に使う API もあります。",
  "The server understood the request but refuses it, even with credentials.":
    "サーバはリクエストを理解しましたが、認証情報があっても拒否します。",
  "Nothing exists at this URL, or the server hides that it does.":
    "この URL には何も存在しないか、サーバが存在を隠しています。",
  "The resource does not support this method; the Allow header lists those it does.":
    "リソースはこのメソッドに対応していません。Allow ヘッダに対応メソッドが示されます。",
  "No representation matches the request's Accept headers.":
    "リクエストの Accept ヘッダに合う表現がありません。",
  "The client must authenticate with the proxy first.":
    "クライアントはまずプロキシで認証する必要があります。",
  "The server gave up waiting for the client to finish sending the request.":
    "サーバはクライアントがリクエストを送り終えるのを待ちきれずに打ち切りました。",
  "The request conflicts with the resource's current state, such as an edit conflict.":
    "リクエストがリソースの現在の状態と競合しています（編集の競合など）。",
  "The resource was removed on purpose and will not come back.":
    "リソースは意図的に削除され、元に戻ることはありません。",
  "The request needs a Content-Length header.": "リクエストには Content-Length ヘッダが必要です。",
  "A conditional header such as If-Match did not hold.":
    "If-Match などの条件ヘッダが成り立ちませんでした。",
  "The request body is larger than the server accepts.":
    "リクエスト本文がサーバの受け付けるサイズを超えています。",
  "The URL is longer than the server will process.": "URL がサーバの処理できる長さを超えています。",
  "The server does not accept the body's Content-Type.":
    "サーバは本文の Content-Type を受け付けません。",
  "The requested byte range lies outside the resource.":
    "要求されたバイト範囲がリソースの範囲外です。",
  "The server cannot meet the request's Expect header.":
    "サーバはリクエストの Expect ヘッダに応えられません。",
  "An April Fools' joke code that some servers use to refuse requests playfully.":
    "エイプリルフールのジョークから生まれたコードで、リクエストを冗談めかして断るのに使うサーバもあります。",
  "The request reached a server that cannot answer for this host.":
    "このホストに応答できないサーバにリクエストが届きました。",
  "The body is well-formed but fails validation.": "本文の形式は正しいものの、検証に失敗しました。",
  "WebDAV: the resource is locked.": "WebDAV：リソースはロックされています。",
  "WebDAV: the request failed because an earlier request failed.":
    "WebDAV：前のリクエストが失敗したため、このリクエストも失敗しました。",
  "The server will not process a request that might be replayed from TLS early data.":
    "TLS の早期データから再送される可能性のあるリクエストを、サーバは処理しません。",
  "The client must switch to another protocol named in the Upgrade header.":
    "クライアントは Upgrade ヘッダで示された別のプロトコルに切り替える必要があります。",
  "The server requires a conditional request to prevent lost updates.":
    "更新の消失を防ぐため、サーバは条件付きリクエストを求めています。",
  "The client hit a rate limit; wait as long as Retry-After says.":
    "クライアントがレート制限に達しました。Retry-After の示す時間だけ待ってください。",
  "The headers, or a single header, are too large.":
    "ヘッダ全体、または単一のヘッダが大きすぎます。",
  "The resource is blocked for legal reasons, such as a court order.":
    "裁判所命令など法的な理由でリソースがブロックされています。",
  "An unexpected error occurred on the server.": "サーバで予期しないエラーが発生しました。",
  "The server does not support the functionality the request needs.":
    "サーバはリクエストに必要な機能に対応していません。",
  "A gateway or proxy got an invalid response from the upstream server.":
    "ゲートウェイまたはプロキシが上流サーバから無効なレスポンスを受け取りました。",
  "The server is overloaded or down for maintenance; Retry-After may say for how long.":
    "サーバが過負荷かメンテナンス中です。Retry-After で期間が示されることがあります。",
  "A gateway or proxy did not get a response from the upstream server in time.":
    "ゲートウェイまたはプロキシが上流サーバから時間内にレスポンスを受け取れませんでした。",
  "The server does not support the request's HTTP version.":
    "サーバはリクエストの HTTP バージョンに対応していません。",
  "The server's content negotiation is misconfigured.":
    "サーバのコンテンツネゴシエーションの設定に誤りがあります。",
  "WebDAV: the server cannot store what the request needs.":
    "WebDAV：リクエストに必要なものをサーバが保存できません。",
  "WebDAV: the server found an infinite loop while processing the request.":
    "WebDAV：リクエストの処理中にサーバが無限ループを検出しました。",
  "The request needs further extensions to be fulfilled.":
    "リクエストを満たすにはさらに拡張が必要です。",
  "The client must sign in to the network first, as on a captive portal.":
    "クライアントはまずネットワークにサインインする必要があります（キャプティブポータルなど）。",
  "Media types the client can handle, in order of preference.":
    "クライアントが扱えるメディアタイプ（優先順）。",
  "Compression formats the client understands.": "クライアントが理解できる圧縮形式。",
  "Languages the user prefers for the response.": "ユーザーがレスポンスに望む言語。",
  "Credentials that authenticate the client, such as a bearer token.":
    "クライアントを認証する資格情報（Bearer トークンなど）。",
  "The media type of the body, in requests and responses.":
    "本文のメディアタイプ（リクエストとレスポンスの両方）。",
  "The size of the body in bytes.": "本文のサイズ（バイト）。",
  "Cookies the browser stored for this site.": "ブラウザがこのサイト用に保存した Cookie。",
  "The host and port the request is for; required in HTTP/1.1.":
    "リクエスト先のホストとポート。HTTP/1.1 では必須です。",
  "Makes the request conditional on the ETag having changed.":
    "ETag が変わった場合だけリクエストを実行させます。",
  "Makes the request conditional on the resource changing after a date.":
    "指定日時以降にリソースが変わった場合だけリクエストを実行させます。",
  "The scheme, host, and port that started a cross-origin or POST request.":
    "クロスオリジンまたは POST リクエストを開始したスキーム、ホスト、ポート。",
  "The address of the page that linked to or requested the resource.":
    "リソースにリンクした、またはリソースを要求したページのアドレス。",
  "Identifies the client software making the request.":
    "リクエストを送るクライアントソフトウェアを識別します。",
  "Asks for only part of the resource, by byte range.":
    "リソースの一部だけをバイト範囲で要求します。",
  "Tells the server whether the request came from the same site or another one.":
    "リクエストが同じサイトから来たか別のサイトから来たかをサーバに伝えます。",
  "The client IP addresses a request passed through proxies for.":
    "プロキシを経由したリクエストの元のクライアント IP アドレス。",
  "The compression applied to the body.": "本文に適用された圧縮。",
  "Whether to show the body inline or download it, and its file name.":
    "本文をページ内に表示するかダウンロードさせるか、およびそのファイル名。",
  "Where to go next after a redirect or a 201 Created.":
    "リダイレクトや 201 Created の後の移動先。",
  "Stores a cookie in the browser, with its scope and lifetime.":
    "スコープと有効期間付きでブラウザに Cookie を保存します。",
  "How long to wait before trying again, in seconds or as a date.":
    "再試行までの待ち時間（秒数または日時）。",
  "How to authenticate, sent with 401 responses.": "認証方法。401 レスポンスとともに送られます。",
  "The methods the resource supports.": "リソースが対応しているメソッド。",
  "Which part of the resource a partial response holds.":
    "部分レスポンスがリソースのどの部分を含むか。",
  "Related resources, such as preload hints or pagination links.":
    "関連リソース（プリロードのヒントやページ送りのリンクなど）。",
  "The software that handled the request.": "リクエストを処理したソフトウェア。",
  "Caching rules, such as how long a response stays fresh and who may store it.":
    "キャッシュのルール（レスポンスが新鮮な期間や保存できる者など）。",
  "An identifier for this version of the resource, used to revalidate caches.":
    "このバージョンのリソースの識別子。キャッシュの再検証に使われます。",
  "When the resource last changed, used to revalidate caches.":
    "リソースが最後に変更された日時。キャッシュの再検証に使われます。",
  "A date after which the response is stale; Cache-Control max-age overrides it.":
    "レスポンスが古くなる日時。Cache-Control の max-age が優先されます。",
  "How many seconds the response has been in a shared cache.":
    "レスポンスが共有キャッシュに置かれてからの秒数。",
  "Request headers that change the response, so caches keep separate copies.":
    "レスポンスを変えるリクエストヘッダ。キャッシュは別々のコピーを保持します。",
  "Tells browsers to use only HTTPS for this host for a period.":
    "一定期間、このホストには HTTPS だけを使うようブラウザに指示します。",
  "Limits where scripts, styles, frames, and other resources may load from.":
    "スクリプト、スタイル、フレームなどのリソースを読み込める場所を制限します。",
  "Stops browsers from guessing a different content type than the declared one.":
    "宣言と異なるコンテンツタイプをブラウザが推測するのを防ぎます。",
  "Controls whether other sites may show the page in a frame; CSP frame-ancestors replaces it.":
    "他サイトがページをフレームに表示できるかを制御します。CSP の frame-ancestors が後継です。",
  "How much of the current URL to send in the Referer header.":
    "Referer ヘッダで現在の URL をどこまで送るか。",
  "Turns browser features such as the camera or geolocation on or off.":
    "カメラや位置情報などのブラウザ機能をオンまたはオフにします。",
  "Isolates the page's window from cross-origin pages it opens or is opened by.":
    "ページのウインドウを、開いた・開かれたクロスオリジンのページから分離します。",
  "Requires embedded resources to allow being loaded, enabling cross-origin isolation.":
    "埋め込みリソースに読み込みの許可を求め、クロスオリジン分離を有効にします。",
  "Limits which sites may embed this resource.": "このリソースを埋め込めるサイトを制限します。",
  "Which origin may read the response, or * for any.":
    "レスポンスを読めるオリジン。* はすべてのオリジン。",
  "Methods allowed for the actual request, sent in preflight responses.":
    "実際のリクエストで許可されるメソッド。プリフライトのレスポンスで送られます。",
  "Request headers allowed for the actual request, sent in preflight responses.":
    "実際のリクエストで許可されるヘッダ。プリフライトのレスポンスで送られます。",
  "Whether the response may be read when the request includes cookies or credentials.":
    "Cookie や資格情報を含むリクエストのレスポンスを読めるかどうか。",
  "Response headers that scripts may read beyond the safe defaults.":
    "安全なデフォルト以外にスクリプトが読めるレスポンスヘッダ。",
  "How many seconds a preflight result may be cached.":
    "プリフライトの結果をキャッシュできる秒数。",
  "Sent in a preflight to say which method the actual request will use.":
    "プリフライトで送られ、実際のリクエストのメソッドを伝えます。",
  "Sent in a preflight to list the headers the actual request will send.":
    "プリフライトで送られ、実際のリクエストが送るヘッダを列挙します。",
  Null: "ヌル",
  "Start of Heading": "ヘッディング開始",
  "Start of Text": "テキスト開始",
  "End of Text": "テキスト終了",
  "End of Transmission": "伝送終了",
  Enquiry: "問い合わせ",
  Acknowledge: "肯定応答",
  Bell: "ベル",
  Backspace: "バックスペース",
  "Horizontal Tab": "水平タブ",
  "Line Feed": "改行",
  "Vertical Tab": "垂直タブ",
  "Form Feed": "改ページ",
  "Carriage Return": "復帰",
  "Shift Out": "シフトアウト",
  "Shift In": "シフトイン",
  "Data Link Escape": "伝送制御拡張",
  "Device Control 1 (XON)": "装置制御 1 (XON)",
  "Device Control 2": "装置制御 2",
  "Device Control 3 (XOFF)": "装置制御 3 (XOFF)",
  "Device Control 4": "装置制御 4",
  "Negative Acknowledge": "否定応答",
  "Synchronous Idle": "同期信号",
  "End of Transmission Block": "伝送ブロック終了",
  "End of Medium": "媒体終了",
  Substitute: "置換",
  Escape: "エスケープ",
  "File Separator": "ファイル区切り",
  "Group Separator": "グループ区切り",
  "Record Separator": "レコード区切り",
  "Unit Separator": "ユニット区切り",
  "Set up": "セットアップ",
  "Stage and commit": "ステージとコミット",
  Branches: "ブランチ",
  Remotes: "リモート",
  History: "履歴",
  "Stash and tags": "スタッシュとタグ",
  Undo: "元に戻す",
  "Create a new repository in the current folder.":
    "現在のフォルダに新しいリポジトリを作成します。",
  "Copy a remote repository to your machine.": "リモートリポジトリを手元にコピーします。",
  "Set the name recorded in your commits.": "コミットに記録される名前を設定します。",
  "Set the email recorded in your commits.": "コミットに記録されるメールアドレスを設定します。",
  "Show changed, staged, and untracked files.":
    "変更済み、ステージ済み、未追跡のファイルを表示します。",
  "Stage a file's changes for the next commit.": "ファイルの変更を次のコミット用にステージします。",
  "Choose which changes to stage, piece by piece.": "ステージする変更を部分ごとに選びます。",
  "Record the staged changes with a message.": "ステージした変更をメッセージ付きで記録します。",
  "Show changes that are not staged yet.": "まだステージしていない変更を表示します。",
  "Show changes that are staged for the next commit.":
    "次のコミット用にステージした変更を表示します。",
  "Stop tracking a file but keep it on disk.": "ファイルの追跡をやめ、ディスク上には残します。",
  "List local branches.": "ローカルブランチを一覧表示します。",
  "Create a branch and switch to it.": "ブランチを作成して切り替えます。",
  "Switch to an existing branch.": "既存のブランチに切り替えます。",
  "Merge another branch into the current one.": "別のブランチを現在のブランチにマージします。",
  "Replay your commits on top of another branch.":
    "自分のコミットを別のブランチの上に積み直します。",
  "Apply one commit from elsewhere to the current branch.":
    "別の場所のコミットを 1 つ現在のブランチに適用します。",
  "Delete a branch that has been merged.": "マージ済みのブランチを削除します。",
  "List remotes and their URLs.": "リモートとその URL を一覧表示します。",
  "Download new commits and branches without changing your work.":
    "作業内容を変えずに新しいコミットとブランチをダウンロードします。",
  "Fetch the remote branch and integrate it into the current one.":
    "リモートブランチを取得して現在のブランチに統合します。",
  "Publish a branch and track it.": "ブランチを公開して追跡します。",
  "Overwrite the remote branch only if nobody else pushed to it.":
    "ほかの誰もプッシュしていない場合にだけリモートブランチを上書きします。",
  "Delete a branch on the remote.": "リモートのブランチを削除します。",
  "Show history as a compact graph.": "履歴をコンパクトなグラフで表示します。",
  "Show a commit's message and changes.": "コミットのメッセージと変更を表示します。",
  "Show who last changed each line of a file.": "ファイルの各行を最後に変更した人を表示します。",
  "List every position HEAD has been at, including lost commits.":
    "失われたコミットも含め、HEAD がたどったすべての位置を一覧表示します。",
  "Search history for the commit that introduced a bug.":
    "バグを持ち込んだコミットを履歴から探します。",
  "Set aside uncommitted changes and clean the working tree.":
    "コミットしていない変更を退避し、作業ツリーをきれいにします。",
  "Reapply the most recent stash and remove it.": "最新のスタッシュを再適用して削除します。",
  "List saved stashes.": "保存したスタッシュを一覧表示します。",
  "Tag the current commit.": "現在のコミットにタグを付けます。",
  "Publish all local tags.": "すべてのローカルタグを公開します。",
  "Discard unstaged changes to a file.": "ファイルのステージしていない変更を破棄します。",
  "Unstage a file but keep its changes.": "変更は残したまま、ファイルのステージを取り消します。",
  "Bring back a file as it was in an earlier commit.":
    "ファイルを以前のコミット時点の状態に戻します。",
  "Add forgotten staged changes to the last commit.":
    "ステージし忘れた変更を直前のコミットに加えます。",
  "Rewrite the last commit's message.": "直前のコミットのメッセージを書き換えます。",
  "Undo the last commit and keep its changes staged.":
    "直前のコミットを取り消し、変更はステージしたまま残します。",
  "Throw away the last commit and its changes.": "直前のコミットとその変更を破棄します。",
  "Create a new commit that undoes an earlier one, safe for shared branches.":
    "以前のコミットを打ち消す新しいコミットを作ります。共有ブランチでも安全です。",
  "Undo a merge or rebase that just finished.": "完了したばかりのマージやリベースを取り消します。",
  "Go back to where HEAD was before the last change, using the reflog.":
    "reflog を使い、直前の変更前に HEAD があった位置に戻ります。",
  "Recover a deleted branch from a commit found in the reflog.":
    "reflog で見つけたコミットから削除したブランチを復元します。",
  "Delete untracked files and folders.": "未追跡のファイルとフォルダを削除します。",
  Commit: "コミット",
  Branch: "ブランチ",
  Templates: "テンプレート",
  "Custom lines": "カスタム行",
  "One pattern per line": "1 行に 1 パターン",
  "Duplicate patterns are removed, keeping the first one.":
    "重複したパターンは削除され、最初のものが残ります。",
  "Choose templates or add your own lines.": "テンプレートを選ぶか、独自の行を追加してください。",
  "Commit type": "コミットの種類",
  "Short description": "短い説明",
  "add login form": "add login form",
  Body: "本文",
  "Explain what changed and why.": "何をなぜ変えたかを説明します。",
  "Breaking change": "破壊的変更",
  "What breaks and how to migrate": "何が壊れ、どう移行するか",
  Issues: "Issue",
  "123, ABC-45": "123, ABC-45",
  "Commit message": "コミットメッセージ",
  "Header: {count} of 72 characters": "ヘッダ：{count}/72 文字",
  "Looks good.": "問題ありません。",
  "Add a short description.": "短い説明を追加してください。",
  "Keep the header under 72 characters.": "ヘッダは 72 文字未満にしてください。",
  "Use the imperative mood, such as “add” instead of “added” or “adds”.":
    "命令形を使ってください（「added」や「adds」ではなく「add」など）。",
  "Start the description with a lowercase letter.": "説明は小文字で始めてください。",
  "Leave out the period at the end of the description.":
    "説明の末尾にピリオドを付けないでください。",
  "Use only letters, numbers, dots, slashes, hyphens, and underscores in the scope.":
    "スコープには英数字、ドット、スラッシュ、ハイフン、アンダースコアだけを使ってください。",
  "A new feature": "新機能",
  "A bug fix": "バグ修正",
  "Documentation only": "ドキュメントのみ",
  "Formatting that does not change behavior": "動作を変えない書式の変更",
  "A code change that is neither a fix nor a feature": "バグ修正でも機能追加でもないコードの変更",
  "A performance improvement": "パフォーマンスの改善",
  "Adding or fixing tests": "テストの追加や修正",
  "Build system or dependencies": "ビルドシステムや依存関係",
  "Continuous integration": "継続的インテグレーション",
  "Maintenance that does not touch source or tests": "ソースやテストに触れない保守作業",
  "Reverts an earlier commit": "以前のコミットを取り消します",
  Ticket: "チケット",
  "ABC-123": "ABC-123",
  Description: "説明",
  "Add OAuth login": "Add OAuth login",
  Hyphen: "ハイフン",
  Underscore: "アンダースコア",
  "Maximum length": "最大長",
  "Branch name": "ブランチ名",
  "Import cURL": "cURL を読み込む",
  "Paste a cURL command": "cURL コマンドを貼り付け",
  Import: "読み込む",
  "This cURL command could not be read: {error}":
    "この cURL コマンドを読み取れませんでした：{error}",
  "Imported the cURL command.": "cURL コマンドを読み込みました。",
  Method: "メソッド",
  Send: "送信",
  "Sending…": "送信中…",
  Params: "パラメータ",
  Auth: "認証",
  Value: "値",
  Enabled: "有効",
  "Add parameter": "パラメータを追加",
  "Add header": "ヘッダを追加",
  "Add field": "フィールドを追加",
  "Query parameters": "クエリパラメータ",
  "Request headers": "リクエストヘッダ",
  Authentication: "認証",
  Basic: "Basic",
  "Bearer token": "Bearer トークン",
  Username: "ユーザー名",
  Password: "パスワード",
  "Body type": "本文の種類",
  JSON: "JSON",
  "Form URL-encoded": "URL エンコードフォーム",
  "Multipart form": "マルチパートフォーム",
  "Raw text": "プレーンテキスト",
  "Form fields": "フォームフィールド",
  "This is not valid JSON; it will be sent as written.":
    "有効な JSON ではありません。書かれたとおりに送信されます。",
  "Set the Content-Type header for raw bodies.":
    "プレーンテキストの本文には Content-Type ヘッダを設定してください。",
  Status: "ステータス",
  Time: "時間",
  Pretty: "整形",
  Raw: "そのまま",
  "Redirected to {url}": "{url} にリダイレクトされました",
  "The response is longer than shown; only the first part is displayed.":
    "レスポンスが表示範囲より長いため、最初の部分だけを表示しています。",
  "This response is binary and cannot be shown as text.":
    "このレスポンスはバイナリのため、テキストとして表示できません。",
  "The request failed. The server may not allow requests from other websites (CORS), or it could not be reached.":
    "リクエストに失敗しました。サーバがほかのサイトからのリクエストを許可していない（CORS）か、接続できなかった可能性があります。",
  "The request timed out or was canceled.":
    "リクエストがタイムアウトしたか、キャンセルされました。",
  "Enter a URL that starts with http:// or https://.":
    "http:// または https:// で始まる URL を入力してください。",
  "Send makes the request directly from your browser to this server, without cookies. Nothing else leaves your device.":
    "「送信」はブラウザからこのサーバへ Cookie なしで直接リクエストします。それ以外のデータがデバイスの外に出ることはありません。",
  "Browsers can only read responses from servers that allow cross-origin requests (CORS). If Send fails, copy the code and run it outside the browser.":
    "ブラウザが読めるのは、クロスオリジンリクエスト（CORS）を許可するサーバのレスポンスだけです。送信に失敗したら、コードをコピーしてブラウザの外で実行してください。",
  "Browsers ignore some headers, such as Cookie, Host, and User-Agent, when sending from a web page.":
    "ウェブページから送信するとき、ブラウザは Cookie、Host、User-Agent など一部のヘッダを無視します。",
  Subnet: "サブネット",
  Range: "範囲",
  IPv6: "IPv6",
  Convert: "変換",
  "Address and prefix": "アドレスとプレフィックス",
  "Prefix length": "プレフィックス長",
  "Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24.":
    "192.168.1.10/24 のように、プレフィックスまたはネットマスク付きで IPv4 アドレスを入力してください。",
  Network: "ネットワーク",
  Netmask: "ネットマスク",
  "Wildcard mask": "ワイルドカードマスク",
  Broadcast: "ブロードキャスト",
  "First usable host": "最初の利用可能ホスト",
  "Last usable host": "最後の利用可能ホスト",
  "Usable hosts": "利用可能ホスト数",
  "Total addresses": "総アドレス数",
  "Netmask in binary": "ネットマスク（2進数）",
  "Address in binary": "アドレス（2進数）",
  Class: "クラス",
  "Address type": "アドレスの種類",
  "Network to split": "分割するネットワーク",
  "Split by": "分割の基準",
  "Number of subnets": "サブネット数",
  "Hosts per subnet": "サブネットあたりのホスト数",
  Count: "数",
  "{count} subnets of /{prefix}": "/{prefix} のサブネット {count} 個",
  "Showing the first {count}.": "最初の {count} 個を表示しています。",
  "The new prefix must be between the network's prefix and /32.":
    "新しいプレフィックスはネットワークのプレフィックスから /32 の間にしてください。",
  "First address": "最初のアドレス",
  "Last address": "最後のアドレス",
  "Enter two IPv4 addresses with the first not after the last.":
    "2 つの IPv4 アドレスを、最初が最後より後にならないように入力してください。",
  "{count} CIDR blocks cover this range.": "{count} 個の CIDR ブロックでこの範囲を表せます。",
  "CIDR blocks": "CIDR ブロック",
  "IPv6 address and prefix": "IPv6 アドレスとプレフィックス",
  "Enter an IPv6 address, optionally with a prefix such as /64.":
    "IPv6 アドレスを入力してください。/64 のようなプレフィックスも付けられます。",
  Compressed: "短縮形",
  Expanded: "完全形",
  "First address in prefix": "プレフィックスの最初のアドレス",
  "Last address in prefix": "プレフィックスの最後のアドレス",
  "Addresses in prefix": "プレフィックス内のアドレス数",
  "Embedded IPv4": "埋め込まれた IPv4",
  "Reverse DNS name": "逆引き DNS 名",
  "As an integer": "整数として",
  "IPv4 address in any format": "任意の形式の IPv4 アドレス",
  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6.":
    "IPv4 アドレスをドット区切り 10 進数、整数、16 進数、2 進数、8 進数、または IPv4 射影 IPv6 で入力してください。",
  "Dotted decimal": "ドット区切り 10 進数",
  Integer: "整数",
  "Dotted hexadecimal": "ドット区切り 16 進数",
  "Dotted octal": "ドット区切り 8 進数",
  "IPv4-mapped IPv6": "IPv4 射影 IPv6",
  "IPv4-mapped IPv6 (hex)": "IPv4 射影 IPv6（16進数）",
  Public: "パブリック",
  Private: "プライベート",
  "Shared address space (CGNAT)": "共有アドレス空間 (CGNAT)",
  Loopback: "ループバック",
  "Link-local": "リンクローカル",
  Documentation: "ドキュメント用",
  Benchmarking: "ベンチマーク用",
  Multicast: "マルチキャスト",
  Reserved: "予約済み",
  "This network": "このネットワーク",
  Unspecified: "未指定",
  "IPv4-mapped": "IPv4 射影",
  "IPv4/IPv6 translation (NAT64)": "IPv4/IPv6 変換 (NAT64)",
  Discard: "破棄",
  Teredo: "Teredo",
  "6to4": "6to4",
  "Unique local (ULA)": "ユニークローカル (ULA)",
  "Site-local (deprecated)": "サイトローカル（非推奨）",
  "Global unicast": "グローバルユニキャスト",
  Yes: "はい",
  No: "いいえ",
  "Keyboard capture area": "キーボード入力エリア",
  "Click here, then press keys.": "ここをクリックしてからキーを押してください。",
  "Press any key": "いずれかのキーを押してください",
  "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured.":
    "Tab でフォーカスがエリアの外に移ります。ブラウザやシステムのショートカットには取得できないものがあります。",
  "Last event": "最新のイベント",
  Key: "キー",
  Location: "位置",
  Standard: "標準",
  Left: "左",
  Right: "右",
  Numpad: "テンキー",
  Modifiers: "修飾キー",
  Repeat: "リピート",
  Composing: "変換中",
  Shortcut: "ショートカット",
  "keyCode and which are deprecated; use key and code in new code.":
    "keyCode と which は非推奨です。新しいコードでは key と code を使ってください。",
  Keyboard: "キーボード",
  "Keys pressed so far: {count}": "これまでに押したキー：{count}",
  "Event log": "イベントログ",
  "No events yet.": "イベントはまだありません。",
  "Base {base}": "{base} 進数",
  "Custom base": "カスタム基数",
  "Group digits": "桁区切り",
  "Uppercase letters": "大文字",
  "Not a valid number in base {base}.": "{base} 進数として有効な数ではありません。",
  "Two's complement": "2 の補数",
  "Bit width": "ビット幅",
  "{bits} bits": "{bits} ビット",
  Signed: "符号付き",
  Unsigned: "符号なし",
  "Does not fit in {bits} bits.": "{bits} ビットに収まりません。",
  "Text as bytes": "テキストをバイトとして",
  "Bit length": "ビット長",
  "Type a number in any field; the others update as you type. Numbers of any size are supported.":
    "どのフィールドに数値を入力しても、ほかのフィールドが入力に合わせて更新されます。任意の大きさの数に対応しています。",
  "Not a valid semantic version.": "有効なセマンティックバージョンではありません。",
  Major: "メジャー",
  Minor: "マイナー",
  Patch: "パッチ",
  Prerelease: "プレリリース",
  "Build metadata": "ビルドメタデータ",
  "Loose parsing": "緩やかに解析",
  "Include prereleases in ranges": "範囲にプレリリースを含める",
  "Next versions": "次のバージョン",
  "Prerelease identifier": "プレリリース識別子",
  Premajor: "Premajor",
  Preminor: "Preminor",
  Prepatch: "Prepatch",
  Compare: "比較",
  "First version": "1 つ目のバージョン",
  "Second version": "2 つ目のバージョン",
  "{first} is lower than {second}.": "{first} は {second} より低いバージョンです。",
  "{first} is higher than {second}.": "{first} は {second} より高いバージョンです。",
  "{first} equals {second}.": "{first} は {second} と同じです。",
  "They differ in: {part}.": "違い：{part}",
  "npm range": "npm の範囲",
  "Not a valid range.": "有効な範囲ではありません。",
  Means: "意味",
  Comparators: "比較子",
  "Lowest matching version": "一致する最小のバージョン",
  "any version": "任意のバージョン",
  "at least {version}": "{version} 以上",
  "greater than {version}": "{version} より大きい",
  "lower than {version}": "{version} 未満",
  "at most {version}": "{version} 以下",
  "exactly {version}": "{version} と一致",
  "Versions to check": "確認するバージョン",
  "One version per line": "1 行に 1 バージョン",
  "Does not match": "一致しません",
  "Highest match: {version}": "最も高い一致：{version}",
  "No version matches.": "一致するバージョンはありません。",
  Sort: "並べ替え",
  "Versions to sort": "並べ替えるバージョン",
  Ascending: "昇順",
  Descending: "降順",
  Sorted: "並べ替え結果",
  "Ignored lines that are not versions: {lines}": "バージョンではないため無視した行：{lines}",
  Parse: "解析",
  Build: "作成",
  UTM: "UTM",
  Clean: "クリーン",
  GitHub: "GitHub",
  "This is not a valid URL.": "有効な URL ではありません。",
  Protocol: "プロトコル",
  Host: "ホスト",
  Hostname: "ホスト名",
  "Unicode hostname": "Unicode ホスト名",
  Port: "ポート",
  "Default ({port})": "デフォルト（{port}）",
  Path: "パス",
  Origin: "オリジン",
  Fragment: "フラグメント",
  "Path segments": "パスのセグメント",
  "Query parameters ({count})": "クエリパラメータ（{count}）",
  "No query parameters.": "クエリパラメータはありません。",
  "Base URL (optional)": "ベース URL（任意）",
  Parameters: "パラメータ",
  "Array style": "配列の形式",
  "Repeat name (a=1&a=2)": "名前を繰り返す (a=1&a=2)",
  "Brackets (a[]=1&a[]=2)": "角かっこ (a[]=1&a[]=2)",
  "Index (a[0]=1&a[1]=2)": "インデックス (a[0]=1&a[1]=2)",
  "Comma (a=1,2)": "カンマ (a=1,2)",
  "Spaces as +": "スペースを + にする",
  "Query string": "クエリ文字列",
  "Full URL": "完全な URL",
  "Website URL": "ウェブサイトの URL",
  "Campaign source": "キャンペーンのソース",
  "Campaign medium": "キャンペーンのメディア",
  "Campaign name": "キャンペーン名",
  "Campaign term": "キャンペーンのキーワード",
  "Campaign content": "キャンペーンのコンテンツ",
  "Campaign ID": "キャンペーン ID",
  Newsletter: "ニュースレター",
  "QR code": "QR コード",
  "Tagged URL": "タグ付き URL",
  "Source, medium, and campaign are the fields analytics tools rely on.":
    "ソース、メディア、キャンペーンは、分析ツールが頼りにするフィールドです。",
  "URLs to clean": "クリーンにする URL",
  "One URL per line": "1 行に 1 URL",
  "Cleaned URLs": "クリーンにした URL",
  "Removed {count} tracking parameters.": "{count} 個のトラッキングパラメータを削除しました。",
  "Parameters to remove": "削除するパラメータ",
  "Tap a parameter to keep it.": "残したいパラメータをタップしてください。",
  "Also remove": "ほかにも削除",
  "Names separated by commas; end with * to match a prefix.":
    "名前はカンマ区切り。末尾に * を付けると前方一致します。",
  "GitHub link": "GitHub のリンク",
  "Paste a repository, folder, file, raw, or SSH link from GitHub.":
    "GitHub のリポジトリ、フォルダ、ファイル、raw、または SSH のリンクを貼り付けてください。",
  Repository: "リポジトリ",
  "Branch or ref": "ブランチまたは ref",
  "Default branch": "デフォルトブランチ",
  "Repository page": "リポジトリのページ",
  "Raw file": "raw ファイル",
  "File page": "ファイルのページ",
  "Folder page": "フォルダのページ",
  "Clone with HTTPS": "HTTPS でクローン",
  "Clone with SSH": "SSH でクローン",
  "Clone command": "クローンコマンド",
  "jsDelivr CDN": "jsDelivr CDN",
  "User agent": "ユーザーエージェント",
  "Paste a User-Agent header": "User-Agent ヘッダを貼り付け",
  "Use this browser": "このブラウザを使う",
  Samples: "サンプル",
  Browser: "ブラウザ",
  Engine: "エンジン",
  "Operating system": "オペレーティングシステム",
  Device: "デバイス",
  "Device type": "デバイスの種類",
  Vendor: "メーカー",
  Model: "モデル",
  Desktop: "デスクトップ",
  Mobile: "モバイル",
  Tablet: "タブレット",
  TV: "テレビ",
  Bot: "ボット",
  Unknown: "不明",
  "Bot or script": "ボットまたはスクリプト",
  "Likely a person's browser": "人が使うブラウザの可能性が高い",
  "Unnamed crawler": "名前のないクローラ",
  "Client hints": "クライアントヒント",
  Brands: "ブランド",
  Platform: "プラットフォーム",
  "Platform version": "プラットフォームのバージョン",
  Architecture: "アーキテクチャ",
  Bitness: "ビット数",
  "Client hints describe this browser only and come from the browser itself, not from the text above.":
    "クライアントヒントはこのブラウザだけを表し、上のテキストではなくブラウザ自身から提供されます。",
  "This browser does not provide User-Agent Client Hints.":
    "このブラウザは User-Agent Client Hints を提供していません。",
  "Bot detection matches known crawler names and common keywords, so treat it as a hint.":
    "ボット検出は既知のクローラ名と一般的なキーワードで判定するため、目安として扱ってください。",
};
