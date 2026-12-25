import { useCallback, useEffect, useState } from "react";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import {
  deleteOpenRouterKey,
  getOpenRouterKeyStatus,
  type KeyStatus,
  setOpenRouterKey,
} from "@/lib/commands/keys";

// The same basic shape check as `clean_key` in src-tauri/src/keys.rs.
const MIN_KEY_CHARS = 20;
const MAX_KEY_CHARS = 512;

/** Gives a quick answer while typing; Rust checks again before saving. */
export function looksLikeApiKey(value: string): boolean {
  const cleaned = value.trim();
  return (
    cleaned.length >= MIN_KEY_CHARS &&
    cleaned.length <= MAX_KEY_CHARS &&
    !/\s/.test(cleaned)
  );
}

/** Loads whether an OpenRouter key is saved, and saves or removes it. */
export function useApiKey() {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [errorCode, setErrorCode] = useState<DatabaseErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await getOpenRouterKeyStatus();
      if (!current) {
        return;
      }
      if (result.ok) {
        setStatus(result.value);
        setErrorCode(null);
      } else {
        setErrorCode(result.code);
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  const apply = useCallback(
    async (
      work: () => Promise<
        { ok: true; value: KeyStatus } | { ok: false; code: DatabaseErrorCode }
      >,
    ): Promise<DatabaseErrorCode | null> => {
      setBusy(true);
      const result = await work();
      setBusy(false);
      if (result.ok) {
        setStatus(result.value);
        setErrorCode(null);
        return null;
      }
      setErrorCode(result.code);
      return result.code;
    },
    [],
  );

  const save = useCallback(
    (apiKey: string) => apply(() => setOpenRouterKey(apiKey.trim())),
    [apply],
  );

  const remove = useCallback(() => apply(deleteOpenRouterKey), [apply]);

  return { status, errorCode, busy, save, remove };
}
