import { callDatabase, hasFields } from "@/lib/commands/database";

/** Matches PAGE_SIZE in src-tauri/src/db/notes.rs. */
export const NOTES_PAGE_SIZE = 50;

export type Note = {
  id: number;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
};

export type NoteSummary = {
  id: number;
  title: string;
  excerpt: string;
  updatedAt: number;
};

const isNote = (value: unknown): value is Note =>
  hasFields(value, {
    id: "number",
    title: "string",
    body: "string",
    createdAt: "number",
    updatedAt: "number",
  });

const isSummaryList = (value: unknown): value is NoteSummary[] =>
  Array.isArray(value) &&
  value.every((item) =>
    hasFields(item, {
      id: "number",
      title: "string",
      excerpt: "string",
      updatedAt: "number",
    }),
  );

const isNothing = (value: unknown): value is null => value === null;

export const createNote = (title: string, body: string) =>
  callDatabase("create_note", { title, body }, isNote);

export const updateNote = (noteId: number, title: string, body: string) =>
  callDatabase("update_note", { noteId, title, body }, isNote);

export const getNote = (noteId: number) =>
  callDatabase("get_note", { noteId }, isNote);

export const deleteNote = (noteId: number) =>
  callDatabase("delete_note", { noteId }, isNothing);

export const listNotes = (query: string, offset: number) =>
  callDatabase("list_notes", { query, offset }, isSummaryList);
