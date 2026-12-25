import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChatErrorCode,
  sendMessage,
  stopGeneration,
} from "@/lib/commands/chat";
import {
  type ChatMessage,
  listChats,
  listMessages,
} from "@/lib/commands/chats";
import type { DatabaseErrorCode } from "@/lib/commands/database";

export type ChatPhase = "idle" | "waiting" | "streaming";

type StreamPayload = { chatId: number; text: string };
type DonePayload = {
  chatId: number;
  message: ChatMessage | null;
  stopped: boolean;
};
type ErrorPayload = { chatId: number; code: ChatErrorCode };

/**
 * The open conversation. Sending saves the user's message in Rust and
 * streams the reply back as events; the reply text in events is the
 * full text so far, so nothing can arrive out of order.
 */
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatId, setChatIdState] = useState<number | null>(null);
  const [phase, setPhase] = useState<ChatPhase>("idle");
  const [streamText, setStreamText] = useState("");
  const [sendError, setSendError] = useState<ChatErrorCode | null>(null);
  const [streamError, setStreamError] = useState<ChatErrorCode | null>(null);
  const [loadError, setLoadError] = useState<DatabaseErrorCode | null>(null);

  const chatIdRef = useRef<number | null>(null);
  const streamTextRef = useRef("");
  const tempIdRef = useRef(0);

  const setChatId = useCallback((id: number | null) => {
    chatIdRef.current = id;
    setChatIdState(id);
  }, []);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages((previous) =>
      previous.some((item) => item.id === message.id)
        ? previous
        : [...previous, message],
    );
  }, []);

  const nextTempId = useCallback(() => {
    tempIdRef.current -= 1;
    return tempIdRef.current;
  }, []);

  // Open the most recent chat, if there is one.
  useEffect(() => {
    let current = true;
    void (async () => {
      const chats = await listChats(0);
      if (!current) {
        return;
      }
      if (!chats.ok) {
        setLoadError(chats.code);
        return;
      }
      const [first] = chats.value;
      if (!first) {
        return;
      }
      const loaded = await listMessages(first.id, null);
      if (!current) {
        return;
      }
      if (!loaded.ok) {
        setLoadError(loaded.code);
        return;
      }
      setChatId(first.id);
      setMessages(loaded.value);
    })();
    return () => {
      current = false;
    };
  }, [setChatId]);

  // Reply events from Rust. Events for another chat are ignored.
  useEffect(() => {
    let disposed = false;
    const unlistens: Array<() => void> = [];
    const subscribe = async <T>(
      name: string,
      handler: (payload: T) => void,
    ) => {
      try {
        const unlisten = await listen<T>(name, (event) =>
          handler(event.payload),
        );
        if (disposed) {
          unlisten();
        } else {
          unlistens.push(unlisten);
        }
      } catch {
        // Outside the app (browser or tests) no events ever arrive.
      }
    };
    const forThisChat = (payloadChatId: number) =>
      chatIdRef.current === null || payloadChatId === chatIdRef.current;

    void subscribe<StreamPayload>("chat:stream", (payload) => {
      if (!forThisChat(payload.chatId)) {
        return;
      }
      setChatId(payload.chatId);
      streamTextRef.current = payload.text;
      setStreamText(payload.text);
      setPhase("streaming");
    });
    void subscribe<DonePayload>("chat:done", (payload) => {
      if (!forThisChat(payload.chatId)) {
        return;
      }
      setChatId(payload.chatId);
      if (payload.message) {
        appendMessage(payload.message);
      }
      streamTextRef.current = "";
      setStreamText("");
      setPhase("idle");
    });
    void subscribe<ErrorPayload>("chat:error", (payload) => {
      if (!forThisChat(payload.chatId)) {
        return;
      }
      setChatId(payload.chatId);
      const partial = streamTextRef.current;
      if (partial.trim()) {
        appendMessage({
          id: nextTempId(),
          chatId: payload.chatId,
          role: "assistant",
          content: partial,
          createdAt: Date.now(),
        });
      }
      streamTextRef.current = "";
      setStreamText("");
      setStreamError(payload.code);
      setPhase("idle");
    });
    return () => {
      disposed = true;
      unlistens.forEach((unlisten) => {
        unlisten();
      });
    };
  }, [appendMessage, nextTempId, setChatId]);

  const send = useCallback(
    async (content: string, modelId: string): Promise<boolean> => {
      setSendError(null);
      setStreamError(null);
      const tempId = nextTempId();
      appendMessage({
        id: tempId,
        chatId: chatIdRef.current ?? 0,
        role: "user",
        content,
        createdAt: Date.now(),
      });
      streamTextRef.current = "";
      setStreamText("");
      setPhase("waiting");
      const result = await sendMessage(chatIdRef.current, modelId, content);
      if (!result.ok) {
        setMessages((previous) =>
          previous.filter((item) => item.id !== tempId),
        );
        setPhase("idle");
        setSendError(result.code);
        return false;
      }
      setChatId(result.value.chatId);
      setMessages((previous) =>
        previous.map((item) =>
          item.id === tempId ? result.value.message : item,
        ),
      );
      return true;
    },
    [appendMessage, nextTempId, setChatId],
  );

  /** Opens a saved chat in place of the current conversation. */
  const openChat = useCallback(
    async (id: number): Promise<boolean> => {
      const loaded = await listMessages(id, null);
      if (!loaded.ok) {
        setLoadError(loaded.code);
        return false;
      }
      setLoadError(null);
      setChatId(id);
      setMessages(loaded.value);
      setSendError(null);
      setStreamError(null);
      streamTextRef.current = "";
      setStreamText("");
      return true;
    },
    [setChatId],
  );

  /** Clears the open conversation, for example after it was deleted. */
  const closeChat = useCallback(() => {
    setChatId(null);
    setMessages([]);
    setSendError(null);
    setStreamError(null);
    streamTextRef.current = "";
    setStreamText("");
  }, [setChatId]);

  const stop = useCallback(() => {
    void stopGeneration();
  }, []);

  const newChat = useCallback(() => {
    setChatId(null);
    setMessages([]);
    setSendError(null);
    setStreamError(null);
    streamTextRef.current = "";
    setStreamText("");
  }, [setChatId]);

  return {
    messages,
    chatId,
    phase,
    streamText,
    sendError,
    streamError,
    loadError,
    send,
    stop,
    newChat,
    openChat,
    closeChat,
  };
}
