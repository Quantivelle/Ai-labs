import { callDatabase, hasFields } from "@/lib/commands/database";

export type Chat = {
  id: number;
  title: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatMessage = {
  id: number;
  chatId: number;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
};

const isChat = (value: unknown): value is Chat =>
  hasFields(value, {
    id: "number",
    title: "string",
    createdAt: "number",
    updatedAt: "number",
  });

export const isChatMessage = (value: unknown): value is ChatMessage => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (
    !hasFields(value, { id: "number", chatId: "number", content: "string" })
  ) {
    return false;
  }
  const role = Reflect.get(value, "role");
  return role === "user" || role === "assistant";
};

const isChatList = (value: unknown): value is Chat[] =>
  Array.isArray(value) && value.every(isChat);

const isChatMessageList = (value: unknown): value is ChatMessage[] =>
  Array.isArray(value) && value.every(isChatMessage);

/** One page of chats, most recently used first. */
export const listChats = (offset: number) =>
  callDatabase("list_chats", { offset }, isChatList);

/** Renames a chat. The saved chat comes back with its new title. */
export const renameChat = (chatId: number, title: string) =>
  callDatabase("rename_chat", { chatId, title }, isChat);

/** Deletes a chat and, with it, all of its messages. */
export const deleteChat = (chatId: number) =>
  callDatabase(
    "delete_chat",
    { chatId },
    (value): value is null => value === null,
  );

export type DocumentAttachment = {
  name: string;
  text: string;
  sharedText: string | null;
};

const isDocumentAttachment = (value: unknown): value is DocumentAttachment => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!hasFields(value, { name: "string", text: "string" })) {
    return false;
  }
  const shared = Reflect.get(value, "sharedText");
  return shared === null || typeof shared === "string";
};

const isNull = (value: unknown): value is null => value === null;

/**
 * Creates a chat titled with the document's name, with the document
 * attached to it. The text stays on this device.
 */
export const createDocumentChat = (name: string, text: string) =>
  callDatabase("create_document_chat", { name, text }, isChat);

/** The document attached to a chat, if there is one. */
export const getDocument = (chatId: number) =>
  callDatabase(
    "get_document",
    { chatId },
    (value): value is DocumentAttachment | null =>
      value === null || isDocumentAttachment(value),
  );

/** Records the exact document prefix the user consented to share. */
export const shareDocument = (chatId: number, sharedText: string) =>
  callDatabase("share_document", { chatId, sharedText }, isNull);

/** Detaches the document from a chat. */
export const removeDocument = (chatId: number) =>
  callDatabase("remove_document", { chatId }, isNull);

/** The latest page of a chat's messages, oldest first. */
export const listMessages = (chatId: number, beforeId: number | null) =>
  callDatabase("list_messages", { chatId, beforeId }, isChatMessageList);
