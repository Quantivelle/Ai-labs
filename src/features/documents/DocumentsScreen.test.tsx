import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentsScreen } from "@/features/documents/DocumentsScreen";
import { PART_LENGTH } from "@/features/documents/split-into-parts";
import { text } from "@/text/en";

/** Makes the app believe it runs in Tauri, with a fake Rust command. */
function mockOpenDocument(reply: () => unknown) {
  vi.stubGlobal("isTauri", true);
  mockIPC((command, args) => {
    expect(command).toBe("open_document");
    expect(args).toEqual({ filterName: "Text, Markdown and PDF" });
    return reply();
  });
}

const chooseFile = () =>
  userEvent.click(screen.getByRole("button", { name: "Choose a file" }));

describe("DocumentsScreen", () => {
  beforeEach(() => {
    render(<DocumentsScreen />);
  });
  afterEach(() => {
    cleanup();
    clearMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the name and text, without running HTML in the file", async () => {
    mockOpenDocument(() => ({ name: "a.md", text: "# Hi <img src=x>" }));
    await chooseFile();
    expect(await screen.findByRole("heading", { name: "a.md" })).toBeTruthy();
    expect(screen.getByText("# Hi <img src=x>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  it.each([
    "too_large",
    "unsupported_format",
    "unsupported_location",
    "encrypted_pdf",
    "no_text_found",
    "not_utf8",
    "read_failed",
  ] as const)("explains the %s error", async (code) => {
    mockOpenDocument(() => Promise.reject(code));
    await chooseFile();
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.documents.errors[code],
    );
  });

  it("rejects an unexpected reply from Rust", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockOpenDocument(() => ({ name: 1 }));
    await chooseFile();
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.documents.errors.unknown,
    );
    expect(log).toHaveBeenCalledOnce();
  });

  it("keeps the open document when the picker is closed", async () => {
    let reply: unknown = { name: "a.txt", text: "first" };
    mockOpenDocument(() => reply);
    await chooseFile();
    await screen.findByText("first");
    reply = null;
    await chooseFile();
    expect(screen.getByText("first")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows long documents in parts and starts new files at part 1", async () => {
    const long = `${"a".repeat(PART_LENGTH)}END`;
    mockOpenDocument(() => ({ name: "long.txt", text: long }));
    await chooseFile();
    await screen.findByText("Part 1 of 2");
    expect(screen.queryByText("END")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("END")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("long.txt");
    await chooseFile();
    expect(await screen.findByText("Part 1 of 2")).toBeTruthy();
  });

  it("says that the installed app is needed in a browser", async () => {
    await chooseFile();
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.documents.errors.app_required,
    );
  });

  it("opens a PDF here only, and shows it like any document", async () => {
    // mockOpenDocument fails the test if any command other than
    // open_document is sent: opening a file never touches the network or AI.
    mockOpenDocument(() => ({ name: "book.pdf", text: "Chapter one" }));
    expect(screen.getByText("PDF (.pdf)")).toBeTruthy();
    await chooseFile();
    expect(
      await screen.findByRole("heading", { name: "book.pdf" }),
    ).toBeTruthy();
    expect(screen.getByText("Chapter one")).toBeTruthy();
  });
});

describe("DocumentsScreen ask AI", () => {
  afterEach(() => {
    cleanup();
    clearMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function mockAskAi(createReply: () => unknown) {
    vi.stubGlobal("isTauri", true);
    mockIPC((command, args) => {
      if (command === "open_document") {
        return { name: "book.pdf", text: "Chapter one" };
      }
      if (command === "create_document_chat") {
        expect(args).toEqual({ name: "book.pdf", text: "Chapter one" });
        return createReply();
      }
      return Promise.reject(`unexpected command ${command}`);
    });
  }

  it("attaches the document to a new chat and hands it to AI Chat", async () => {
    const askedFor: number[] = [];
    mockAskAi(() => ({
      id: 42,
      title: "book.pdf",
      createdAt: 1767225600000,
      updatedAt: 1767225600000,
    }));
    render(<DocumentsScreen onAskAi={(id) => askedFor.push(id)} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Choose a file" }),
    );
    await screen.findByText("Chapter one");
    await userEvent.click(
      screen.getByRole("button", { name: text.documents.askAi }),
    );
    await waitFor(() => expect(askedFor).toEqual([42]));
  });

  it("explains when the chat could not be created", async () => {
    const askedFor: number[] = [];
    mockAskAi(() => Promise.reject("unavailable"));
    render(<DocumentsScreen onAskAi={(id) => askedFor.push(id)} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Choose a file" }),
    );
    await screen.findByText("Chapter one");
    await userEvent.click(
      screen.getByRole("button", { name: text.documents.askAi }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      text.documents.askFailed,
    );
    expect(askedFor).toEqual([]);
  });
});
