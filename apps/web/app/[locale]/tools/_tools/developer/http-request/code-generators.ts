import { hasText, isRecord } from "../../../../../../lib/values";
import { quoteBash } from "../web-shared/quote-bash";
import {
  encodeFormFields,
  getAuthorizationHeader,
  getHeadersWithAuth,
  type ResolvedRequest,
} from "./request-model";

export const codeTargets = [
  "curl",
  "curl-windows",
  "fetch",
  "axios",
  "python",
  "go",
  "php",
  "httpie",
  "node",
] as const;

export type CodeTarget = (typeof codeTargets)[number];

export const codeTargetLabels: Readonly<Record<CodeTarget, string>> = {
  curl: "cURL (bash)",
  "curl-windows": "cURL (Windows cmd)",
  fetch: "JavaScript fetch",
  axios: "Axios",
  python: "Python requests",
  go: "Go net/http",
  php: "PHP cURL",
  httpie: "HTTPie",
  node: "Node.js https",
};

const multipartBoundary = "----LocalToolsFormBoundary7MA4YWxkTrZu0gW";

export function generateCode<RequestType extends ResolvedRequest>(
  request: Readonly<RequestType>,
  target: CodeTarget,
) {
  switch (target) {
    case "curl":
      return generateCurl(request, quoteBash, " \\\n  ");
    case "curl-windows":
      return generateCurl(request, quoteWindows, " ^\n  ");
    case "fetch":
      return generateFetch(request);
    case "axios":
      return generateAxios(request);
    case "python":
      return generatePython(request);
    case "go":
      return generateGo(request);
    case "php":
      return generatePhp(request);
    case "httpie":
      return generateHttpie(request);
    case "node":
      return generateNode(request);
    default:
      throw new RangeError("Unexpected target");
  }
}

function quoteWindows(text: string) {
  const escaped = text
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll(/[^\w\s\-:=+~'/.,?;()*`]/gu, "^$&")
    .replaceAll(/%(?=\w)/gu, "%^")
    .replaceAll(/\r?\n/gu, "^\n\n");
  return `^"${escaped}^"`;
}

function generateCurl<RequestType extends ResolvedRequest>(
  request: Readonly<RequestType>,
  quote: (text: string) => string,
  separator: string,
) {
  const parts = ["curl"];
  const hasBody = request.body.type !== "none";
  const isImpliedMethod = request.method === (hasBody ? "POST" : "GET");
  if (request.method === "HEAD") parts.push("--head");
  else if (!isImpliedMethod) parts.push(`-X ${request.method}`);
  parts.push(quote(request.url));
  for (const [name, value] of request.headers) parts.push(`-H ${quote(`${name}: ${value}`)}`);
  if (request.auth?.type === "basic") {
    parts.push(`-u ${quote(`${request.auth.username}:${request.auth.password}`)}`);
  } else if (request.auth) {
    parts.push(`-H ${quote(`Authorization: ${getAuthorizationHeader(request.auth)}`)}`);
  }
  switch (request.body.type) {
    case "text":
      parts.push(`--data-raw ${quote(request.body.text)}`);
      break;
    case "form":
      parts.push(`--data-raw ${quote(encodeFormFields(request.body.fields))}`);
      break;
    case "multipart":
      for (const [name, value] of request.body.fields) {
        parts.push(`--form-string ${quote(`${name}=${value}`)}`);
      }
      break;
    case "none":
      break;
  }
  return parts.join(separator);
}

function jsString(text: string) {
  return JSON.stringify(text);
}

function indentLines(text: string, indent: string) {
  return text.replaceAll("\n", `\n${indent}`);
}

function formatJsHeaders(headers: readonly Readonly<[string, string]>[], indent: string) {
  const lines = headers.map(function formatHeader([name, value]) {
    return `${indent}  ${jsString(name)}: ${jsString(value)},`;
  });
  return `{\n${lines.join("\n")}\n${indent}}`;
}

function getPrettyJson(text: string) {
  return JSON.stringify(JSON.parse(text) as unknown, null, 2);
}

function generateJsBody<RequestType extends ResolvedRequest>(
  request: Readonly<RequestType>,
  indent: string,
) {
  const { body } = request;
  switch (body.type) {
    case "none":
      return { setup: "", value: undefined };
    case "text":
      return body.isJson
        ? {
            setup: "",
            value: `JSON.stringify(${indentLines(getPrettyJson(body.text), indent)})`,
          }
        : { setup: "", value: jsString(body.text) };
    case "form":
      return {
        setup: "",
        value: `new URLSearchParams(${indentLines(JSON.stringify(body.fields, null, 2), indent)})`,
      };
    case "multipart":
      return {
        setup: `const formData = new FormData();\n${body.fields
          .map(function appendField([name, value]: readonly [string, string]) {
            return `formData.append(${jsString(name)}, ${jsString(value)});`;
          })
          .join("\n")}\n\n`,
        value: "formData",
      };
    default:
      throw new RangeError("Unexpected type");
  }
}

function generateFetch<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const headers = getHeadersWithAuth(request);
  const body = generateJsBody(request, "  ");
  const options = [`  method: ${jsString(request.method)},`];
  if (headers.length > 0) options.push(`  headers: ${formatJsHeaders(headers, "  ")},`);
  if (body.value !== undefined) options.push(`  body: ${body.value},`);
  return `${body.setup}const response = await fetch(${jsString(request.url)}, {\n${options.join("\n")}\n});\n\nconsole.log(response.status);\nconsole.log(await response.text());`;
}

function generateAxios<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const headers = getHeadersWithAuth(request);
  const body = generateJsBody(request, "  ");
  const options = [
    `  method: ${jsString(request.method.toLowerCase())},`,
    `  url: ${jsString(request.url)},`,
  ];
  if (headers.length > 0) options.push(`  headers: ${formatJsHeaders(headers, "  ")},`);
  if (body.value !== undefined) {
    const data =
      request.body.type === "text" && request.body.isJson
        ? indentLines(getPrettyJson(request.body.text), "  ")
        : body.value;
    options.push(`  data: ${data},`);
  }
  return `import axios from "axios";\n\n${body.setup}const response = await axios({\n${options.join("\n")}\n});\n\nconsole.log(response.status);\nconsole.log(response.data);`;
}

function toPythonLiteral(value: unknown, indent = ""): string {
  if (value === null) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return JSON.stringify(value);
  const innerIndent = `${indent}    `;
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value.map(function formatItem(item: unknown) {
      return `${innerIndent}${toPythonLiteral(item, innerIndent)}`;
    });
    return `[\n${items.join(",\n")},\n${indent}]`;
  }
  if (!isRecord(value)) throw new TypeError("Expected a JSON object");
  const entries = Object.entries(value);
  if (entries.length === 0) return "{}";
  const items = entries.map(function formatEntry([key, item]: readonly [string, unknown]) {
    return `${innerIndent}${JSON.stringify(key)}: ${toPythonLiteral(item, innerIndent)}`;
  });
  return `{\n${items.join(",\n")},\n${indent}}`;
}

function toPythonPairs(pairs: readonly Readonly<[string, string]>[], asTuples: boolean) {
  const keys = new Set(
    pairs.map(function readKey([key]) {
      return key;
    }),
  );
  if (keys.size === pairs.length && !asTuples) {
    return toPythonLiteral(Object.fromEntries(pairs));
  }
  return `[\n${pairs
    .map(function formatPair([key, value]) {
      return `    (${JSON.stringify(key)}, ${JSON.stringify(value)}),`;
    })
    .join("\n")}\n]`;
}

function generatePython<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const lines = ["import requests", "", `url = ${JSON.stringify(request.url)}`];
  const headers = request.auth?.type === "bearer" ? getHeadersWithAuth(request) : request.headers;
  const callArguments = [JSON.stringify(request.method), "url"];
  if (headers.length > 0) {
    lines.push(`headers = ${toPythonLiteral(Object.fromEntries(headers))}`);
    callArguments.push("headers=headers");
  }
  const { body } = request;
  if (body.type === "text" && body.isJson) {
    lines.push(`payload = ${toPythonLiteral(JSON.parse(body.text) as unknown)}`);
    callArguments.push("json=payload");
  } else if (body.type === "text") {
    lines.push(`payload = ${JSON.stringify(body.text)}`);
    callArguments.push('data=payload.encode("utf-8")');
  } else if (body.type === "form") {
    lines.push(`payload = ${toPythonPairs(body.fields, false)}`);
    callArguments.push("data=payload");
  } else if (body.type === "multipart") {
    lines.push(
      `files = [\n${body.fields
        .map(function formatField([name, value]: readonly [string, string]) {
          return `    (${JSON.stringify(name)}, (None, ${JSON.stringify(value)})),`;
        })
        .join("\n")}\n]`,
    );
    callArguments.push("files=files");
  }
  if (request.auth?.type === "basic") {
    callArguments.push(
      `auth=(${JSON.stringify(request.auth.username)}, ${JSON.stringify(request.auth.password)})`,
    );
  }
  lines.push(
    "",
    `response = requests.request(${callArguments.join(", ")})`,
    "",
    "print(response.status_code)",
    "print(response.text)",
  );
  return lines.join("\n");
}

function goString(text: string) {
  return !text.includes("`") && text.includes('"') ? `\`${text}\`` : JSON.stringify(text);
}

function generateGo<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const imports = new Set(["fmt", "io", "net/http"]);
  const setup: string[] = [];
  let bodyExpression = "nil";
  let contentTypeLine: string | undefined;
  const { body } = request;
  if (body.type === "text") {
    imports.add("strings");
    setup.push(`\tbody := strings.NewReader(${goString(body.text)})`);
    bodyExpression = "body";
  } else if (body.type === "form") {
    imports.add("strings");
    setup.push(`\tbody := strings.NewReader(${goString(encodeFormFields(body.fields))})`);
    bodyExpression = "body";
  } else if (body.type === "multipart") {
    imports.add("bytes");
    imports.add("mime/multipart");
    setup.push("\tvar body bytes.Buffer", "\twriter := multipart.NewWriter(&body)");
    for (const [name, value] of body.fields) {
      setup.push(`\twriter.WriteField(${goString(name)}, ${goString(value)})`);
    }
    setup.push("\twriter.Close()");
    bodyExpression = "&body";
    contentTypeLine = '\treq.Header.Set("Content-Type", writer.FormDataContentType())';
  }
  const lines = [
    "package main",
    "",
    "import (",
    ...[...imports].toSorted().map(function formatImport(name) {
      return `\t${JSON.stringify(name)}`;
    }),
    ")",
    "",
    "func main() {",
    ...setup,
    `\treq, err := http.NewRequest(${JSON.stringify(request.method)}, ${goString(request.url)}, ${bodyExpression})`,
    "\tif err != nil {",
    "\t\tpanic(err)",
    "\t}",
  ];
  for (const [name, value] of request.headers) {
    lines.push(`\treq.Header.Set(${goString(name)}, ${goString(value)})`);
  }
  if (hasText(contentTypeLine)) lines.push(contentTypeLine);
  if (request.auth?.type === "basic") {
    lines.push(
      `\treq.SetBasicAuth(${goString(request.auth.username)}, ${goString(request.auth.password)})`,
    );
  } else if (request.auth) {
    lines.push(
      `\treq.Header.Set("Authorization", ${goString(getAuthorizationHeader(request.auth))})`,
    );
  }
  lines.push(
    "",
    "\tresp, err := http.DefaultClient.Do(req)",
    "\tif err != nil {",
    "\t\tpanic(err)",
    "\t}",
    "\tdefer resp.Body.Close()",
    "",
    "\tdata, err := io.ReadAll(resp.Body)",
    "\tif err != nil {",
    "\t\tpanic(err)",
    "\t}",
    "\tfmt.Println(resp.Status)",
    "\tfmt.Println(string(data))",
    "}",
  );
  return lines.join("\n");
}

function phpString(text: string) {
  return `'${text.replaceAll("\\", "\\\\").replaceAll("'", String.raw`\'`)}'`;
}

function generatePhp<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const options = [
    `    CURLOPT_URL => ${phpString(request.url)},`,
    "    CURLOPT_RETURNTRANSFER => true,",
  ];
  if (request.method === "HEAD") options.push("    CURLOPT_NOBODY => true,");
  else if (request.method !== "GET") {
    options.push(`    CURLOPT_CUSTOMREQUEST => ${phpString(request.method)},`);
  }
  const headers = request.auth?.type === "bearer" ? getHeadersWithAuth(request) : request.headers;
  if (headers.length > 0) {
    options.push(
      `    CURLOPT_HTTPHEADER => [\n${headers
        .map(function formatHeader([name, value]: readonly [string, string]) {
          return `        ${phpString(`${name}: ${value}`)},`;
        })
        .join("\n")}\n    ],`,
    );
  }
  const { body } = request;
  if (body.type === "text") options.push(`    CURLOPT_POSTFIELDS => ${phpString(body.text)},`);
  if (body.type === "form") {
    options.push(`    CURLOPT_POSTFIELDS => ${phpString(encodeFormFields(body.fields))},`);
  }
  if (body.type === "multipart") {
    options.push(
      `    CURLOPT_POSTFIELDS => [\n${body.fields
        .map(function formatField([name, value]: readonly [string, string]) {
          return `        ${phpString(name)} => ${phpString(value)},`;
        })
        .join("\n")}\n    ],`,
    );
  }
  if (request.auth?.type === "basic") {
    options.push(
      `    CURLOPT_USERPWD => ${phpString(`${request.auth.username}:${request.auth.password}`)},`,
    );
  }
  return [
    "<?php",
    "",
    "$curl = curl_init();",
    "",
    "curl_setopt_array($curl, [",
    ...options,
    "]);",
    "",
    "$response = curl_exec($curl);",
    "$status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);",
    "curl_close($curl);",
    "",
    "echo $status . PHP_EOL;",
    "echo $response;",
  ].join("\n");
}

function generateHttpie<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const parts = ["http"];
  const { body } = request;
  if (body.type === "form") parts.push("--form");
  if (body.type === "multipart") parts.push("--multipart");
  if (request.auth?.type === "basic") {
    parts.push(`--auth ${quoteBash(`${request.auth.username}:${request.auth.password}`)}`);
  } else if (request.auth) {
    parts.push(`--auth-type bearer --auth ${quoteBash(request.auth.token)}`);
  }
  if (body.type === "text") parts.push(`--raw ${quoteBash(body.text)}`);
  parts.push(request.method, quoteBash(request.url));
  const headers =
    body.type === "form"
      ? request.headers.filter(function isNotContentType([name]: readonly [string, string]) {
          return name.toLowerCase() !== "content-type";
        })
      : request.headers;
  for (const [name, value] of headers) parts.push(quoteBash(`${name}:${value}`));
  if (body.type === "form" || body.type === "multipart") {
    for (const [name, value] of body.fields) parts.push(quoteBash(`${name}=${value}`));
  }
  return parts.join(" \\\n  ");
}

function buildMultipartBody(fields: readonly Readonly<[string, string]>[]) {
  return `${fields
    .map(function formatPart([name, value]) {
      return `--${multipartBoundary}\r\nContent-Disposition: form-data; name="${name.replaceAll('"', "%22")}"\r\n\r\n${value}\r\n`;
    })
    .join("")}--${multipartBoundary}--\r\n`;
}

function generateNode<RequestType extends ResolvedRequest>(request: Readonly<RequestType>) {
  const isHttps = !request.url.toLowerCase().startsWith("http:");
  const headers = [...getHeadersWithAuth(request)];
  const { body } = request;
  let bodyText: string | undefined;
  if (body.type === "text") bodyText = body.text;
  if (body.type === "form") bodyText = encodeFormFields(body.fields);
  if (body.type === "multipart") {
    bodyText = buildMultipartBody(body.fields);
    headers.push(["Content-Type", `multipart/form-data; boundary=${multipartBoundary}`]);
  }
  const headerLines = headers.map(function formatHeader([name, value]: readonly [string, string]) {
    return `    ${jsString(name)}: ${jsString(value)},`;
  });
  if (bodyText !== undefined) headerLines.push('    "Content-Length": Buffer.byteLength(body),');
  const lines = [`import { request } from "node:${isHttps ? "https" : "http"}";`, ""];
  if (bodyText !== undefined) lines.push(`const body = ${jsString(bodyText)};`, "");
  lines.push(
    `const req = request(${jsString(request.url)}, {`,
    `  method: ${jsString(request.method)},`,
    `  headers: {\n${headerLines.join("\n")}\n  },`,
    "}, function handleResponse(res) {",
    '  let data = "";',
    '  res.setEncoding("utf8");',
    '  res.on("data", function collect(chunk) {',
    "    data += chunk;",
    "  });",
    '  res.on("end", function finish() {',
    "    console.log(res.statusCode);",
    "    console.log(data);",
    "  });",
    "});",
    "",
    'req.on("error", function fail(error) {',
    "  console.error(error);",
    "});",
  );
  if (bodyText !== undefined) lines.push("req.write(body);");
  lines.push("req.end();");
  return lines.join("\n");
}
