import type { JsonValue } from "../../../../json/types";
import type { JsonShape } from "../shared/json-shape";

import { hasText } from "../../../../../../lib/values";
import { addJsonSample, createJsonShape, isRequiredProperty } from "../shared/json-shape";

export interface TypeScriptOptions {
  readonly declaration: "interface" | "type";
  readonly exportTypes: boolean;
  readonly optionalProperties: boolean;
  readonly output: "typescript" | "zod";
  readonly readonly: boolean;
  readonly rootName: string;
}

export function generateTypeScript(samples: readonly JsonValue[], options: TypeScriptOptions) {
  const shape = createJsonShape();
  for (const sample of samples) addJsonSample(shape, sample);
  const rootName = toTypeName(options.rootName) || "Root";
  return options.output === "zod"
    ? new ZodWriter(options).write(shape, rootName)
    : new TypeScriptWriter(options).write(shape, rootName);
}

function toTypeName(text: string) {
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const name = words
    .map(function capitalize(word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join("");
  return /^\p{N}/u.test(name) ? `T${name}` : name;
}

function singularize(word: string) {
  if (/ies$/iu.test(word) && word.length > 3) return `${word.slice(0, -3)}y`;
  if (/(?:ss|us|is)$/iu.test(word)) return word;
  if (/(?:ches|shes|xes|ses)$/iu.test(word)) return word.slice(0, -2);
  if (/s$/iu.test(word) && word.length > 1) return word.slice(0, -1);
  return word;
}

function formatKey(key: string) {
  return /^[A-Za-z_$][\w$]*$/u.test(key) ? key : JSON.stringify(key);
}

function getKinds<ShapeType extends JsonShape>(shape: Readonly<ShapeType>) {
  const kinds = new Set(shape.kinds);
  if (kinds.has("integer")) {
    kinds.delete("integer");
    kinds.add("number");
  }
  return kinds;
}

function isNamedObject<ShapeType extends JsonShape>(shape: Readonly<ShapeType>) {
  return shape.kinds.has("object") && shape.properties.size > 0;
}

class TypeScriptWriter {
  private readonly declarations: string[] = [];
  private readonly namesByBody = new Map<string, string>();
  private readonly usedNames = new Set<string>();
  private readonly options: TypeScriptOptions;

  constructor(options: TypeScriptOptions) {
    this.options = options;
  }

  write<ShapeType extends JsonShape>(shape: Readonly<ShapeType>, rootName: string) {
    const exportKeyword = this.options.exportTypes ? "export " : "";
    if (isNamedObject(shape) && getKinds(shape).size === 1) {
      this.declareObject(shape, rootName);
    } else {
      this.usedNames.add(rootName);
      const placeholder = this.declarations.push("") - 1;
      const type = this.typeFor(
        shape,
        singularize(rootName) === rootName ? `${rootName}Item` : singularize(rootName),
      );
      this.declarations[placeholder] = `${exportKeyword}type ${rootName} = ${type};`;
    }
    return `${this.declarations.join("\n\n")}\n`;
  }

  private uniqueName(base: string) {
    let name = base || "Item";
    for (let suffix = 2; this.usedNames.has(name); suffix += 1) name = `${base}${suffix}`;
    this.usedNames.add(name);
    return name;
  }

  private declareObject<ShapeType extends JsonShape>(
    shape: Readonly<ShapeType>,
    nameHint: string,
  ): string {
    const name = this.uniqueName(nameHint);
    const placeholder = this.declarations.push("") - 1;
    const readonly = this.options.readonly ? "readonly " : "";
    const lines: string[] = [];
    for (const [key, propertyShape] of shape.properties) {
      const optional =
        this.options.optionalProperties && !isRequiredProperty(shape, propertyShape) ? "?" : "";
      const type = this.typeFor(propertyShape, toTypeName(key));
      lines.push(`  ${readonly}${formatKey(key)}${optional}: ${type};`);
    }
    const body = lines.join("\n");
    const existing = this.namesByBody.get(body);
    if (hasText(existing)) {
      this.declarations.splice(placeholder, 1);
      this.usedNames.delete(name);
      return existing;
    }
    this.namesByBody.set(body, name);
    const exportKeyword = this.options.exportTypes ? "export " : "";
    this.declarations[placeholder] =
      this.options.declaration === "interface"
        ? `${exportKeyword}interface ${name} {\n${body}\n}`
        : `${exportKeyword}type ${name} = {\n${body}\n};`;
    return name;
  }

  private typeFor<ShapeType extends JsonShape>(
    shape: Readonly<ShapeType>,
    nameHint: string,
  ): string {
    const parts: string[] = [];
    const kinds = getKinds(shape);
    for (const kind of ["string", "number", "boolean"] as const) {
      if (kinds.has(kind)) parts.push(kind);
    }
    if (kinds.has("object")) {
      parts.push(
        shape.properties.size > 0
          ? this.declareObject(shape, nameHint || "Item")
          : "Record<string, unknown>",
      );
    }
    if (kinds.has("array")) {
      const items =
        shape.items && shape.items.count > 0
          ? this.typeFor(shape.items, singularize(nameHint))
          : "unknown";
      const element = items.includes(" | ") ? `(${items})` : items;
      parts.push(this.options.readonly ? `readonly ${element}[]` : `${element}[]`);
    }
    if (kinds.has("null")) parts.push("null");
    return parts.length > 0 ? parts.join(" | ") : "unknown";
  }
}

class ZodWriter {
  private readonly declarations: string[] = [];
  private readonly namesByBody = new Map<string, string>();
  private readonly usedNames = new Set<string>();
  private readonly options: TypeScriptOptions;

  constructor(options: TypeScriptOptions) {
    this.options = options;
  }

  write<ShapeType extends JsonShape>(shape: Readonly<ShapeType>, rootName: string) {
    const exportKeyword = this.options.exportTypes ? "export " : "";
    let rootSchema: string;
    if (isNamedObject(shape) && getKinds(shape).size === 1) {
      rootSchema = this.declareObject(shape, rootName);
    } else {
      const expression = this.schemaFor(
        shape,
        singularize(rootName) === rootName ? `${rootName}Item` : singularize(rootName),
      );
      rootSchema = this.uniqueName(rootName);
      this.declarations.push(
        `${exportKeyword}const ${rootSchema}Schema = ${expression};`,
        `${exportKeyword}type ${rootSchema} = z.infer<typeof ${rootSchema}Schema>;`,
      );
    }
    return `import { z } from "zod";\n\n${this.declarations.join("\n\n")}\n`;
  }

  private uniqueName(base: string) {
    let name = base || "Item";
    for (let suffix = 2; this.usedNames.has(name); suffix += 1) name = `${base}${suffix}`;
    this.usedNames.add(name);
    return name;
  }

  private declareObject<ShapeType extends JsonShape>(
    shape: Readonly<ShapeType>,
    nameHint: string,
  ): string {
    const lines: string[] = [];
    for (const [key, propertyShape] of shape.properties) {
      const optional =
        this.options.optionalProperties && !isRequiredProperty(shape, propertyShape)
          ? ".optional()"
          : "";
      lines.push(
        `  ${formatKey(key)}: ${this.schemaFor(propertyShape, toTypeName(key))}${optional},`,
      );
    }
    const body = lines.join("\n");
    const existing = this.namesByBody.get(body);
    if (hasText(existing)) return existing;
    const name = this.uniqueName(nameHint);
    this.namesByBody.set(body, name);
    const exportKeyword = this.options.exportTypes ? "export " : "";
    const readonly = this.options.readonly ? ".readonly()" : "";
    this.declarations.push(
      `${exportKeyword}const ${name}Schema = z.object({\n${body}\n})${readonly};`,
      `${exportKeyword}type ${name} = z.infer<typeof ${name}Schema>;`,
    );
    return name;
  }

  private schemaFor<ShapeType extends JsonShape>(
    shape: Readonly<ShapeType>,
    nameHint: string,
  ): string {
    const parts: string[] = [];
    const kinds = shape.kinds;
    if (kinds.has("string")) parts.push("z.string()");
    if (kinds.has("number")) parts.push("z.number()");
    else if (kinds.has("integer")) parts.push("z.number().int()");
    if (kinds.has("boolean")) parts.push("z.boolean()");
    if (kinds.has("object")) {
      parts.push(
        shape.properties.size > 0
          ? `${this.declareObject(shape, nameHint || "Item")}Schema`
          : "z.record(z.string(), z.unknown())",
      );
    }
    if (kinds.has("array")) {
      const items =
        shape.items && shape.items.count > 0
          ? this.schemaFor(shape.items, singularize(nameHint))
          : "z.unknown()";
      parts.push(`z.array(${items})`);
    }
    const nullable = kinds.has("null");
    if (parts.length === 0) return nullable ? "z.null()" : "z.unknown()";
    const base =
      parts.length === 1 ? (parts[0] ?? "z.unknown()") : `z.union([${parts.join(", ")}])`;
    return nullable ? `${base}.nullable()` : base;
  }
}
