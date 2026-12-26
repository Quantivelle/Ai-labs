import { callDatabase } from "@/lib/commands/database";

export type KeyStatus = {
  hasKey: boolean;
  storage: "secure" | "session";
};

/** Rust only ever sends whether a key exists, never the key itself. */
const isKeyStatus = (value: unknown): value is KeyStatus => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const storage = Reflect.get(value, "storage");
  return (
    typeof Reflect.get(value, "hasKey") === "boolean" &&
    (storage === "secure" || storage === "session")
  );
};

export const getOpenRouterKeyStatus = () =>
  callDatabase("get_openrouter_key_status", {}, isKeyStatus);

export const setOpenRouterKey = (apiKey: string) =>
  callDatabase("set_openrouter_key", { apiKey }, isKeyStatus);

export const deleteOpenRouterKey = () =>
  callDatabase("delete_openrouter_key", {}, isKeyStatus);
