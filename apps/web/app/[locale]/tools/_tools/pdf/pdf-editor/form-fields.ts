import {
  PDFBool,
  PDFCheckBox,
  PDFDropdown,
  PDFName,
  PDFRadioGroup,
  PDFTextField,
  type PDFDocument,
} from "pdf-lib";

export type FormField =
  | { readonly kind: "checkbox"; readonly name: string; readonly value: boolean }
  | {
      readonly kind: "dropdown";
      readonly name: string;
      readonly options: readonly string[];
      readonly value: string;
    }
  | {
      readonly kind: "radio";
      readonly name: string;
      readonly options: readonly string[];
      readonly value: string;
    }
  | {
      readonly kind: "text";
      readonly multiline: boolean;
      readonly name: string;
      readonly value: string;
    };

export type FormValues = Readonly<Record<string, boolean | string>>;

export function readFormFields<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
): FormField[] {
  const fields: FormField[] = [];
  for (const field of document.getForm().getFields()) {
    const name = field.getName();
    if (field.isReadOnly()) continue;
    if (field instanceof PDFTextField) {
      fields.push({
        kind: "text",
        multiline: field.isMultiline(),
        name,
        value: field.getText() ?? "",
      });
    } else if (field instanceof PDFCheckBox) {
      fields.push({ kind: "checkbox", name, value: field.isChecked() });
    } else if (field instanceof PDFRadioGroup) {
      fields.push({
        kind: "radio",
        name,
        options: field.getOptions(),
        value: field.getSelected() ?? "",
      });
    } else if (field instanceof PDFDropdown) {
      fields.push({
        kind: "dropdown",
        name,
        options: field.getOptions(),
        value: field.getSelected()[0] ?? "",
      });
    }
  }
  return fields;
}

export function fillFormFields<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  values: FormValues,
) {
  const form = document.getForm();
  if (Object.keys(values).length > 0) form.deleteXFA();
  for (const [name, value] of Object.entries(values)) {
    const field = form.getFieldMaybe(name);
    if (field instanceof PDFTextField && typeof value === "string") {
      field.setText(value || undefined);
    } else if (field instanceof PDFCheckBox && typeof value === "boolean") {
      if (value) field.check();
      else field.uncheck();
    } else if (field instanceof PDFRadioGroup && typeof value === "string") {
      if (value) field.select(value);
      else field.clear();
    } else if (field instanceof PDFDropdown && typeof value === "string") {
      if (value) field.select(value);
      else field.clear();
    }
  }
  try {
    form.updateFieldAppearances();
    return true;
  } catch {
    form.acroForm.dict.set(PDFName.of("NeedAppearances"), PDFBool.True);
    return false;
  }
}
