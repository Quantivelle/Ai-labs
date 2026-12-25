import type { Channel } from "@tauri-apps/api/core";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotesScreen } from "@/features/notes/NotesScreen";
import type { Note } from "@/lib/commands/notes";
import { text } from "@/text/en";

/** A stand-in for the Rust commands, which have their own tests. */
function mockNotes(titles: string[]) {
  const backend = {
    notes: titles.map(
      (title, index): Note => ({
        id: index + 1,
        title,
        body: `Text of ${title}`,
        createdAt: 1,
        updatedAt: 1,
      }),
    ),
    searches: [] as unknown[],
    failWith: null as string | null,
    pressBack: null as (() => Promise<unknown>) | null,
  };

  vi.stubGlobal("isTauri", true);
  mockIPC((command, payload) => {
    if (backend.failWith) {
      return Promise.reject(backend.failWith);
    }
    const args = payload as {
      noteId: number;
      title: string;
      body: string;
      query: string;
      offset: number;
      handler: Channel;
    };
    const { notes } = backend;
    const found = notes.find((note) => note.id === args.noteId);
    switch (command) {
      case "list_notes":
        backend.searches.push(args.query);
        return notes
          .filter((note) => note.title.includes(args.query))
          .slice(args.offset, args.offset + 50)
          .map(({ id, title, body, updatedAt }) => ({
            id,
            title,
            excerpt: body,
            updatedAt,
          }));
      case "get_note":
        return found ?? Promise.reject("not_found");
      case "create_note": {
        const { title, body } = args;
        const id = notes.length + 1;
        const note = { id, title, body, createdAt: 2, updatedAt: 2 };
        notes.push(note);
        return note;
      }
      case "update_note":
        return Object.assign(found ?? {}, {
          title: args.title,
          body: args.body,
        });
      case "delete_note":
        backend.notes = notes.filter((note) => note !== found);
        return null;
      case "plugin:app|register_listener":
        backend.pressBack = async () => {
          await act(() => args.handler.onmessage({}));
        };
        return null;
      case "plugin:app|remove_listener":
        backend.pressBack = null;
        return null;
      default:
        throw new Error(`Unexpected command: ${command}`);
    }
  });
  return backend;
}

const onNeedsAttention = vi.fn();
const show = () => render(<NotesScreen onNeedsAttention={onNeedsAttention} />);
const click = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole("button", { name }));
const title = () => screen.getByLabelText<HTMLInputElement>("Title");

describe("NotesScreen", () => {
  afterEach(() => {
    cleanup();
    clearMocks();
    onNeedsAttention.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates a note and shows it in the list", async () => {
    const backend = mockNotes([]);
    show();
    expect(await screen.findByText("No notes yet.")).toBeTruthy();
    expect(screen.getByText(text.notes.privacy)).toBeTruthy();

    await click("New note");
    expect(document.activeElement).toBe(title());
    const save = screen.getByRole<HTMLButtonElement>("button", {
      name: "Save note",
    });
    expect(save.disabled).toBe(true);
    await userEvent.type(title(), "Physics");
    await userEvent.type(screen.getByLabelText("Note"), "Speed");
    await userEvent.click(save);
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(save.disabled).toBe(true);

    await click("Back to notes");
    expect(await screen.findByRole("button", { name: /Physics/ })).toBeTruthy();
    expect(backend.notes).toHaveLength(1);
  });

  it("updates the same note when it is saved again", async () => {
    const backend = mockNotes(["Old"]);
    show();
    await click(/Old/);
    expect((await screen.findByLabelText<HTMLInputElement>("Note")).value).toBe(
      "Text of Old",
    );
    await userEvent.type(title(), " 2");
    await click("Save note");
    await screen.findByText("Saved.");
    await userEvent.type(title(), "3");
    expect(screen.getByText("Not saved yet.")).toBeTruthy();
    await click("Save note");
    await screen.findByText("Saved.");
    expect(backend.notes.map((note) => note.title)).toEqual(["Old 23"]);
  });

  it("deletes a note only after confirmation", async () => {
    const backend = mockNotes(["Keep", "Remove"]);
    show();
    await click(/Remove/);
    await click("Delete");
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    await click("Cancel");
    expect(backend.notes).toHaveLength(2);

    await click("Delete");
    await click("Delete");
    expect(await screen.findByRole("button", { name: /Keep/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(backend.notes.map((note) => note.title)).toEqual(["Keep"]);
  });

  it("asks before unsaved text is discarded", async () => {
    mockNotes([]);
    show();
    await click("New note");
    await userEvent.type(title(), "Draft");
    await click("Back to notes");
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    await click("Keep editing");
    expect(title().value).toBe("Draft");

    await click("Back to notes");
    await click("Discard");
    expect(await screen.findByText("No notes yet.")).toBeTruthy();
  });

  it("never discards unsaved text with Android's Back button", async () => {
    vi.stubGlobal("navigator", { ...navigator, userAgent: "Android 14" });
    const backend = mockNotes([]);
    show();
    await screen.findByText("No notes yet.");
    expect(backend.pressBack).toBeNull();

    await click("New note");
    await userEvent.type(title(), "Draft");
    await backend.pressBack?.();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(onNeedsAttention).toHaveBeenCalledOnce();
    await backend.pressBack?.();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(title().value).toBe("Draft");

    await click("Save note");
    await screen.findByText("Saved.");
    await backend.pressBack?.();
    expect(await screen.findByRole("button", { name: /Draft/ })).toBeTruthy();
    await waitFor(() => expect(backend.pressBack).toBeNull());
  });

  it("keeps the typed text when saving fails", async () => {
    const backend = mockNotes([]);
    show();
    await click("New note");
    await userEvent.type(title(), "Precious");
    backend.failWith = "unavailable";
    await click("Save note");
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.notes.errors.unavailable,
    );
    expect(title().value).toBe("Precious");
    backend.failWith = null;
    await click("Save note");
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });

  it("searches after a pause and keeps the search after editing", async () => {
    const backend = mockNotes(["Physics", "Maths"]);
    show();
    await screen.findByRole("button", { name: /Maths/ });
    await userEvent.type(screen.getByLabelText("Search notes"), "Phys");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Maths/ })).toBeNull(),
    );
    expect(backend.searches).toEqual(["", "Phys"]);

    await click(/Physics/);
    await click("Back to notes");
    await screen.findByRole("button", { name: /Physics/ });
    expect(screen.queryByRole("button", { name: /Maths/ })).toBeNull();

    await userEvent.type(screen.getByLabelText("Search notes"), "zzz");
    expect(await screen.findByText("No notes match your search.")).toBeTruthy();
  });

  it("loads long lists one page at a time", async () => {
    mockNotes(Array.from({ length: 51 }, (_, index) => `Item ${index}`));
    show();
    await screen.findByRole("button", { name: /Item 49/ });
    expect(screen.queryByRole("button", { name: /Item 50/ })).toBeNull();
    await click("Show more notes");
    await screen.findByRole("button", { name: /Item 50/ });
    expect(
      screen.queryByRole("button", { name: "Show more notes" }),
    ).toBeNull();
  });

  it("rejects an unexpected reply from Rust", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("isTauri", true);
    mockIPC(() => [{ id: "1" }]);
    show();
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.notes.errors.unknown,
    );
    expect(log).toHaveBeenCalledOnce();
  });
});
