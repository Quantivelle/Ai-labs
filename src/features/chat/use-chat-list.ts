import { useCallback, useRef, useState } from "react";
import {
  type Chat,
  deleteChat,
  listChats,
  renameChat,
} from "@/lib/commands/chats";
import type { DatabaseErrorCode } from "@/lib/commands/database";

// Matches the page size Rust returns, so loading more knows when the
// last page has been reached.
const PAGE_SIZE = 50;

/**
 * The saved chats for the list view, loaded a page at a time. Renaming
 * moves a chat to the top, matching its new activity time in Rust.
 */
export function useChatList() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loadError, setLoadError] = useState<DatabaseErrorCode | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const offsetRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await listChats(0);
    setLoading(false);
    if (!result.ok) {
      setLoadError(result.code);
      return;
    }
    setLoadError(null);
    offsetRef.current = result.value.length;
    setChats(result.value);
    setHasMore(result.value.length === PAGE_SIZE);
  }, []);

  const showMore = useCallback(async () => {
    setLoading(true);
    const result = await listChats(offsetRef.current);
    setLoading(false);
    if (!result.ok) {
      setLoadError(result.code);
      return;
    }
    setLoadError(null);
    offsetRef.current += result.value.length;
    setChats((previous) => [...previous, ...result.value]);
    setHasMore(result.value.length === PAGE_SIZE);
  }, []);

  const rename = useCallback(
    async (id: number, title: string): Promise<DatabaseErrorCode | null> => {
      const result = await renameChat(id, title);
      if (!result.ok) {
        return result.code;
      }
      const renamed = result.value;
      setChats((previous) => [
        renamed,
        ...previous.filter((chat) => chat.id !== id),
      ]);
      return null;
    },
    [],
  );

  const remove = useCallback(
    async (id: number): Promise<DatabaseErrorCode | null> => {
      const result = await deleteChat(id);
      if (!result.ok) {
        return result.code;
      }
      offsetRef.current = Math.max(0, offsetRef.current - 1);
      setChats((previous) => previous.filter((chat) => chat.id !== id));
      return null;
    },
    [],
  );

  return { chats, loadError, loading, hasMore, load, showMore, rename, remove };
}
