import { invoke, isTauri } from "@tauri-apps/api/core";

// All but the last two match DatabaseError in src-tauri/src/db/mod.rs.
const errorCodes = [
  "invalid_input",
  "not_found",
  "newer_version",
  "unavailable",
  "app_required",
  "unknown",
] as const;

export type DatabaseErrorCode = (typeof errorCodes)[number];

export type DatabaseResult<T> =
  { ok: true; value: T } | { ok: false; code: DatabaseErrorCode };

/** Checks that a value is an object whose fields have the given types. */
export function hasFields(
  value: unknown,
  fields: Record<string, "string" | "number">,
): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.entries(fields).every(
      ([name, type]) => typeof Reflect.get(value, name) === type,
    )
  );
}

/** Calls a Rust database command and checks its reply. */
export async function callDatabase<T>(
  command: string,
  args: Record<string, unknown>,
  isValid: (value: unknown) => value is T,
): Promise<DatabaseResult<T>> {
  if (!isTauri()) {
    return { ok: false, code: "app_required" };
  }

  try {
    const value = await invoke<unknown>(command, args);
    if (isValid(value)) {
      return { ok: true, value };
    }
    console.error(`${command} returned an unexpected result.`);
    return { ok: false, code: "unknown" };
  } catch (error) {
    const code = errorCodes.find((known) => known === error);
    if (!code) {
      console.error(`${command} failed.`, error);
    }
    return { ok: false, code: code ?? "unknown" };
  }
}
