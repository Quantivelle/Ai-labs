import { useCallback, useEffect, useRef, useState } from "react";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import {
  type FreeModelList,
  listFreeModels,
  refreshFreeModels,
} from "@/lib/commands/models";

/**
 * Loads the saved free-model list, then refreshes it in the background
 * when it is missing or stale. Offline, the saved list stays on screen.
 */
export function useFreeModels() {
  const [list, setList] = useState<FreeModelList | null>(null);
  const [errorCode, setErrorCode] = useState<DatabaseErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [updateFailed, setUpdateFailed] = useState(false);
  const saved = useRef<FreeModelList | null>(null);

  const applyList = useCallback((value: FreeModelList) => {
    saved.current = value;
    setList(value);
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    const result = await refreshFreeModels();
    setBusy(false);
    if (result.ok) {
      applyList(result.value);
      setErrorCode(null);
      setUpdateFailed(!result.value.updated);
    } else {
      setErrorCode(result.code);
      setUpdateFailed(saved.current !== null);
    }
  }, [applyList]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: applyList and refresh only use refs and setters.
  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await listFreeModels();
      if (!current) {
        return;
      }
      if (!result.ok) {
        setErrorCode(result.code);
        return;
      }
      applyList(result.value);
      if (result.value.stale) {
        await refresh();
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  return { list, errorCode, busy, updateFailed, refresh };
}
