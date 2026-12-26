import { invoke, isTauri } from "@tauri-apps/api/core";

export type OpenedDocument = { name: string; text: string };

// All but the last two match DocumentError in src-tauri/src/documents/mod.rs.
const errorCodes = [
  "too_large",
  "unsupported_format",
  "unsupported_location",
  "encrypted_pdf",
  "no_text_found",
  "not_utf8",
  "read_failed",
  "app_required",
  "unknown",
] as const;

export type DocumentErrorCode = (typeof errorCodes)[number];

export type OpenDocumentResult =
  | { status: "opened"; document: OpenedDocument }
  | { status: "cancelled" }
  | { status: "failed"; code: DocumentErrorCode };

function isOpenedDocument(value: unknown): value is OpenedDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "text" in value &&
    typeof value.text === "string"
  );
}

/** Asks Rust to show the file picker and read the chosen file. */
export async function openDocument(
  filterName: string,
): Promise<OpenDocumentResult> {
  if (!isTauri()) {
    return { status: "failed", code: "app_required" };
  }

  try {
    const result = await invoke<unknown>("open_document", { filterName });
    if (result === null) {
      return { status: "cancelled" };
    }
    if (isOpenedDocument(result)) {
      return { status: "opened", document: result };
    }
    console.error("open_document returned an unexpected result.");
    return { status: "failed", code: "unknown" };
  } catch (error) {
    const code = errorCodes.find((known) => known === error);
    if (!code) {
      console.error("open_document failed.", error);
    }
    return { status: "failed", code: code ?? "unknown" };
  }
}
