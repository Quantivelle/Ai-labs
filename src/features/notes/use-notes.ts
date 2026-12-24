import { useEffect, useRef, useState } from "react";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import {
  listNotes,
  NOTES_PAGE_SIZE,
  type NoteSummary,
} from "@/lib/commands/notes";

const SEARCH_DELAY_MS = 250;

/** Loads the notes that match `query`, one page at a time. */
export function useNotes(query: string) {
  const [notes, setNotes] = useState<NoteSummary[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [errorCode, setErrorCode] = useState<DatabaseErrorCode | null>(null);
  // Replies can arrive out of order. Only the newest request may change state.
  const newestRequest = useRef(0);

  async function load(search: string, shown: NoteSummary[]) {
    newestRequest.current += 1;
    const request = newestRequest.current;
    const result = await listNotes(search, shown.length);
    if (request !== newestRequest.current) {
      return;
    }
    if (result.ok) {
      setNotes([...shown, ...result.value]);
      setHasMore(result.value.length === NOTES_PAGE_SIZE);
      setErrorCode(null);
    } else {
      setErrorCode(result.code);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` only uses refs and setters.
  useEffect(() => {
    // Wait for a pause in typing, so slow devices do not search on every key.
    const timer = setTimeout(
      () => void load(query, []),
      query === "" ? 0 : SEARCH_DELAY_MS,
    );
    return () => {
      clearTimeout(timer);
      newestRequest.current += 1;
    };
  }, [query]);

  return {
    notes,
    hasMore,
    errorCode,
    loadMore: () => load(query, notes ?? []),
  };
}
