import { invoke, isTauri } from "@tauri-apps/api/core";
import type { ChatMessage } from "@/lib/commands/chats";
import { isChatMessage } from "@/lib/commands/chats";

// All but the last two match ChatError in src-tauri/src/chat.rs.
const chatErrorCodes = [
  "no_key",
  "invalid_key",
  "insufficient_credits",
  "model_unavailable",
  "model_not_free",
  "rate_limited",
  "offline",
  "server_error",
  "bad_response",
  "too_long",
  "busy",
  "invalid_input",
  "not_found",
  "unavailable",
  "app_required",
  "unknown",
] as const;

export type ChatErrorCode = (typeof chatErrorCodes)[number];

export type ChatResult<T> =
  { ok: true; value: T } | { ok: false; code: ChatErrorCode };

export type SendReceipt = {
  chatId: number;
  message: ChatMessage;
};

const isSendReceipt = (value: unknown): value is SendReceipt =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "chatId") === "number" &&
  isChatMessage(Reflect.get(value, "message"));

/**
 * Saves the message and starts the reply streaming. The reply itself
 * arrives through chat:stream / chat:done / chat:error events.
 */
export async function sendMessage(
  chatId: number | null,
  modelId: string,
  content: string,
): Promise<ChatResult<SendReceipt>> {
  if (!isTauri()) {
    return { ok: false, code: "app_required" };
  }
  try {
    const value = await invoke<unknown>("send_message", {
      chatId,
      modelId,
      content,
    });
    if (isSendReceipt(value)) {
      return { ok: true, value };
    }
    console.error("send_message returned an unexpected result.");
    return { ok: false, code: "unknown" };
  } catch (error) {
    const code = chatErrorCodes.find((known) => known === error);
    if (!code) {
      console.error("send_message failed.", error);
    }
    return { ok: false, code: code ?? "unknown" };
  }
}

/** Asks Rust to stop the streaming reply, keeping what arrived. */
export async function stopGeneration(): Promise<void> {
  if (!isTauri()) {
    return;
  }
  try {
    await invoke("stop_generation");
  } catch (error) {
    console.error("stop_generation failed.", error);
  }
}
