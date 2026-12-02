import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonSchemaMessageKey } from "./json-schema-messages";
import type { SchemaViolation } from "./validate-json-schema";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

const limitTemplates = {
  minimum: "Must be at least {limit}.",
  maximum: "Must be at most {limit}.",
  exclusiveMinimum: "Must be greater than {limit}.",
  exclusiveMaximum: "Must be less than {limit}.",
  multipleOf: "Must be a multiple of {limit}.",
  minLength: "Must have at least {limit} characters.",
  maxLength: "Must have at most {limit} characters.",
  minItems: "Must have at least {limit} items.",
  maxItems: "Must have at most {limit} items.",
  minProperties: "Must have at least {limit} properties.",
  maxProperties: "Must have at most {limit} properties.",
} as const satisfies Record<string, JsonSchemaMessageKey>;

/** Explains a failed schema keyword in the reader's language. */
export function describeSchemaViolation(
  violation: SchemaViolation,
  messages: ToolMessages<JsonSchemaMessageKey>,
) {
  if ("limit" in violation) {
    return formatMessage(messages[limitTemplates[violation.keyword]], { limit: violation.limit });
  }
  switch (violation.keyword) {
    case "type":
      return formatMessage(messages["Expected {expected} but found {actual}."], {
        expected: violation.expected,
        actual: violation.actual,
      });
    case "required":
      return formatMessage(messages["Missing required property “{property}”."], {
        property: violation.property,
      });
    case "additionalProperties":
      return formatMessage(messages["Property “{property}” is not allowed."], {
        property: violation.property,
      });
    case "enum":
      return messages["Not one of the allowed values."];
    case "const":
      return messages["Does not equal the required constant."];
    case "uniqueItems":
      return messages["Items must be unique."];
    case "pattern":
      return formatMessage(messages["Does not match the pattern {pattern}."], {
        pattern: violation.pattern,
      });
    case "format":
      return formatMessage(messages["Not a valid {format}."], { format: violation.format });
    case "anyOf":
      return messages["Does not match any of the allowed schemas."];
    case "oneOf":
      return formatMessage(
        messages["Matches {count} of the oneOf schemas instead of exactly one."],
        {
          count: violation.count,
        },
      );
    case "not":
      return messages["Must not match the schema in “not”."];
    case "false":
      return messages["No value is allowed here."];
    case "ref":
      return formatMessage(messages["Cannot resolve the reference {reference}."], {
        reference: violation.reference,
      });
  }
}
