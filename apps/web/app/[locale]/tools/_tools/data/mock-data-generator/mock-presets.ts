import type { MockField, MockFieldType } from "./generate-mock-data";

export const mockPresets = ["users", "orders", "products", "posts"] as const;

export type MockPreset = (typeof mockPresets)[number];

type FieldSpec = [
  name: string,
  type: MockFieldType,
  options?: Partial<Omit<MockField, "id" | "name" | "type">>,
];

const presetFields: Readonly<Record<MockPreset, readonly FieldSpec[]>> = {
  users: [
    ["id", "sequence"],
    ["first_name", "firstName"],
    ["last_name", "lastName"],
    ["email", "email"],
    ["username", "username"],
    ["phone", "phone"],
    ["city", "city"],
    ["country", "country"],
    ["job_title", "jobTitle"],
    ["is_active", "boolean"],
    ["created_at", "timestamp"],
  ],
  orders: [
    ["order_id", "uuid"],
    ["customer", "fullName"],
    ["email", "email"],
    ["product", "product"],
    ["quantity", "integer", { minimum: 1, maximum: 5 }],
    ["unit_price", "price", { minimum: 5, maximum: 250 }],
    ["status", "enum", { values: "pending, paid, shipped, delivered, cancelled" }],
    ["shipping_address", "address"],
    ["ordered_at", "date"],
  ],
  products: [
    ["id", "sequence", { minimum: 1000 }],
    ["name", "product"],
    ["brand", "company"],
    ["color", "color"],
    ["price", "price", { minimum: 1, maximum: 500 }],
    ["rating", "float", { minimum: 1, maximum: 5 }],
    ["stock", "integer", { minimum: 0, maximum: 500 }],
    ["in_stock", "boolean"],
  ],
  posts: [
    ["id", "sequence"],
    ["title", "sentence"],
    ["body", "paragraph"],
    ["author", "username"],
    ["url", "url"],
    ["likes", "integer", { minimum: 0, maximum: 1000 }],
    ["published_at", "timestamp"],
  ],
};

/** Default options for a new field of any type. */
export function createMockField(id: number, name: string, type: MockFieldType): MockField {
  return {
    id,
    name,
    type,
    minimum: type === "sequence" ? 1 : 0,
    maximum: type === "price" ? 100 : 1000,
    startDate: "2020-01-01",
    endDate: "2025-12-31",
    values: "alpha, beta, gamma",
  };
}

/** The fields of a preset dataset, with ids starting after `firstId`. */
export function createPresetFields(preset: MockPreset, firstId: number): MockField[] {
  return presetFields[preset].map(function createField([name, type, options], index) {
    return Object.assign(createMockField(firstId + index, name, type), options);
  });
}
