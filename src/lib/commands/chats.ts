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

/** The latest page of a chat's messages, oldest first. */
export const listMessages = (chatId: number, beforeId: number | null) =>
  callDatabase("list_messages", { chatId, beforeId }, isChatMessageList);
