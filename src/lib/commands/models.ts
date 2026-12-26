import { callDatabase, hasFields } from "@/lib/commands/database";

export type FreeModel = {
  id: string;
  name: string;
  contextLength: number;
};

export type FreeModelList = {
  models: FreeModel[];
  fetchedAt: number;
  stale: boolean;
  /** True only when a network refresh supplied this list just now. */
  updated: boolean;
};

const isFreeModel = (value: unknown): value is FreeModel =>
  hasFields(value, {
    id: "string",
    name: "string",
    contextLength: "number",
  });

const isFreeModelList = (value: unknown): value is FreeModelList => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const models = Reflect.get(value, "models");
  return (
    Array.isArray(models) &&
    models.every(isFreeModel) &&
    typeof Reflect.get(value, "fetchedAt") === "number" &&
    typeof Reflect.get(value, "stale") === "boolean" &&
    typeof Reflect.get(value, "updated") === "boolean"
  );
};

/** The saved list only. Never touches the network. */
export const listFreeModels = () =>
  callDatabase("list_free_models", {}, isFreeModelList);

/** Fetches the current list. Falls back to the saved list when offline. */
export const refreshFreeModels = () =>
  callDatabase("refresh_free_models", {}, isFreeModelList);
