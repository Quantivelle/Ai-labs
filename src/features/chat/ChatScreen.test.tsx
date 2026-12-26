import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatScreen } from "@/features/chat/ChatScreen";
import { text } from "@/text/en";

const eventHandlers = vi.hoisted(
  () => new Map<string, (event: { payload: unknown }) => void>(),
);

vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: unknown }) => void) => {
    eventHandlers.set(name, handler);
    return Promise.resolve(() => {
      eventHandlers.delete(name);
    });
  },
}));

const fireEvent = (name: string, payload: unknown) => {
  act(() => {
    eventHandlers.get(name)?.({ payload });
  });
};

// Split so the source never contains a whole key-shaped string.
const VALID_KEY = [
  "sk-or-v1-",
  "0123456789abcdef0123456789abcdef",
  "0123456789abcdef0123456789abcdef",
].join("");

/** A stand-in for the Rust key commands, which have their own tests. */
function mockKeys(hasKey: boolean) {
  const backend = {
    hasKey,
    savedKey: null as string | null,
    failWith: null as string | null,
    models: [] as { id: string; name: string; contextLength: number }[],
    refreshedModels: null as
      | null
      | {
          id: string;
          name: string;
          contextLength: number;
        }[],
    chats: [] as {
      id: number;
      title: string;
      createdAt: number;
      updatedAt: number;
    }[],
    messagesByChat: {} as Record<
      number,
      {
        id: number;
        chatId: number;
        role: string;
        content: string;
        createdAt: number;
      }[]
    >,
    sendError: null as string | null,
    sentTo: null as null | {
      chatId: number | null;
      modelId: string;
      content: string;
    },
    stopCalls: 0,
    nextChatId: 1,
    renameError: null as string | null,
    deleteError: null as string | null,
    renamedTo: null as null | { chatId: number; title: string },
    documents: {} as Record<
      number,
      { name: string; text: string; sharedText: string | null }
    >,
    documentError: null as string | null,
    calls: [] as string[],
  };

  vi.stubGlobal("isTauri", true);
  mockIPC((command, payload) => {
    if (backend.failWith) {
      return Promise.reject(backend.failWith);
    }
    switch (command) {
      case "get_openrouter_key_status":
      case "delete_openrouter_key":
        if (command === "delete_openrouter_key") {
          backend.hasKey = false;
          backend.savedKey = null;
        }
        return { hasKey: backend.hasKey, storage: "secure" };
      case "set_openrouter_key": {
        const args = payload as { apiKey: string };
        backend.savedKey = args.apiKey;
        backend.hasKey = true;
        return { hasKey: true, storage: "secure" };
      }
      case "list_free_models":
        return {
          models: backend.models,
          fetchedAt: 1767225600000,
          stale: false,
          updated: false,
        };
      case "refresh_free_models":
        if (backend.refreshedModels) {
          backend.models = backend.refreshedModels;
          return {
            models: backend.models,
            fetchedAt: 1767312000000,
            stale: false,
            updated: true,
          };
        }
        return {
          models: backend.models,
          fetchedAt: 1767225600000,
          stale: false,
          updated: false,
        };
      case "list_chats": {
        const args = payload as { offset: number };
        return backend.chats.slice(args.offset, args.offset + 50);
      }
      case "rename_chat": {
        const args = payload as { chatId: number; title: string };
        if (backend.renameError) {
          return Promise.reject(backend.renameError);
        }
        const chat = backend.chats.find((item) => item.id === args.chatId);
        if (!chat) {
          return Promise.reject("not_found");
        }
        backend.renamedTo = args;
        chat.title = args.title;
        chat.updatedAt = 1767312000000;
        return { ...chat };
      }
      case "delete_chat": {
        const args = payload as { chatId: number };
        if (backend.deleteError) {
          return Promise.reject(backend.deleteError);
        }
        backend.chats = backend.chats.filter((item) => item.id !== args.chatId);
        return null;
      }
      case "list_messages": {
        const args = payload as { chatId: number };
        return backend.messagesByChat[args.chatId] ?? [];
      }
      case "send_message": {
        backend.calls.push("send_message");
        const args = payload as {
          chatId: number | null;
          modelId: string;
          content: string;
        };
        backend.sentTo = args;
        if (backend.sendError) {
          return Promise.reject(backend.sendError);
        }
        const sentChatId = args.chatId ?? backend.nextChatId;
        return {
          chatId: sentChatId,
          message: {
            id: 900,
            chatId: sentChatId,
            role: "user",
            content: args.content,
            createdAt: 1767225600000,
          },
        };
      }
      case "stop_generation":
        backend.stopCalls += 1;
        return null;
      case "get_document": {
        backend.calls.push("get_document");
        const args = payload as { chatId: number };
        return backend.documents[args.chatId] ?? null;
      }
      case "share_document": {
        backend.calls.push("share_document");
        if (backend.documentError) {
          return Promise.reject(backend.documentError);
        }
        const args = payload as { chatId: number; sharedText: string };
        const doc = backend.documents[args.chatId];
        if (!doc) {
          return Promise.reject("not_found");
        }
        doc.sharedText = args.sharedText;
        return null;
      }
      case "remove_document": {
        backend.calls.push("remove_document");
        if (backend.documentError) {
          return Promise.reject(backend.documentError);
        }
        const args = payload as { chatId: number };
        delete backend.documents[args.chatId];
        return null;
      }
      case "create_document_chat": {
        backend.calls.push("create_document_chat");
        const args = payload as { name: string; text: string };
        const id = backend.nextChatId;
        backend.nextChatId += 1;
        const chat = {
          id,
          title: args.name,
          createdAt: 1767312000000,
          updatedAt: 1767312000000,
        };
        backend.chats.unshift(chat);
        backend.documents[id] = {
          name: args.name,
          text: args.text,
          sharedText: null,
        };
        return chat;
      }
      default:
        return Promise.reject(`unexpected command ${command}`);
    }
  });
  return backend;
}

const show = () => render(<ChatScreen />);
const keyInput = () =>
  screen.getByPlaceholderText<HTMLInputElement>(apiKey.placeholder);
const apiKey = text.chat.apiKey;

describe("ChatScreen API key", () => {
  afterEach(() => {
    eventHandlers.clear();
    cleanup();
    clearMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("adds a key through the dialog and then shows it as saved", async () => {
    const backend = mockKeys(false);
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: apiKey.add }),
    );

    const input = keyInput();
    expect(input.type).toBe("password");
    const showButton = screen.getByRole("button", { name: apiKey.show });
    await userEvent.click(showButton);
    expect(input.type).toBe("text");
    await userEvent.click(screen.getByRole("button", { name: apiKey.hide }));
    expect(input.type).toBe("password");

    await userEvent.type(input, "too short");
    await userEvent.click(screen.getByRole("button", { name: apiKey.save }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(backend.savedKey).toBeNull();

    await userEvent.clear(input);
    await userEvent.type(input, VALID_KEY);
    await userEvent.click(screen.getByRole("button", { name: apiKey.save }));

    expect(await screen.findByText(apiKey.saved)).toBeTruthy();
    expect(backend.savedKey).toBe(VALID_KEY);
    expect(screen.queryByRole("button", { name: apiKey.add })).toBeNull();
  });

  it("replaces a saved key", async () => {
    const backend = mockKeys(true);
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: apiKey.replace }),
    );
    await userEvent.type(keyInput(), VALID_KEY);
    await userEvent.click(screen.getByRole("button", { name: apiKey.save }));
    expect(await screen.findByText(apiKey.saved)).toBeTruthy();
    expect(backend.savedKey).toBe(VALID_KEY);
  });

  it("removes a saved key after confirmation", async () => {
    mockKeys(true);
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: apiKey.remove }),
    );
    expect(await screen.findByText(apiKey.removeTitle)).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: apiKey.remove });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText(apiKey.notSet)).toBeTruthy();
  });

  it("shows the saved free models with their count", async () => {
    const backend = mockKeys(false);
    backend.models = [
      { id: "a/free", name: "Alpha", contextLength: 64000 },
      { id: "b/free", name: "Beta", contextLength: 128000 },
    ];
    show();
    expect(await screen.findByText(/2 models listed as \$0\./)).toBeTruthy();
    expect(screen.getByText("Alpha")).toBeTruthy();
    expect(screen.getByText("128,000 tokens")).toBeTruthy();
  });

  it("refreshes the free model list on request", async () => {
    const backend = mockKeys(false);
    backend.models = [{ id: "a/free", name: "Alpha", contextLength: 64000 }];
    backend.refreshedModels = [
      { id: "b/free", name: "Beta", contextLength: 128000 },
    ];
    show();
    expect(await screen.findByText("Alpha")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: text.chat.freeModels.refresh }),
    );
    expect(await screen.findByText("Beta")).toBeTruthy();
    expect(screen.queryByText("Alpha")).toBeNull();
  });

  it("keeps the dialog open and shows the error when saving fails", async () => {
    const backend = mockKeys(false);
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: apiKey.add }),
    );
    await screen.findByText(/No model list yet/);
    backend.failWith = "unavailable";
    await userEvent.type(keyInput(), VALID_KEY);
    await userEvent.click(screen.getByRole("button", { name: apiKey.save }));
    expect(await screen.findByText(apiKey.errors.unavailable)).toBeTruthy();
    expect(keyInput().value).toBe(VALID_KEY);
  });

  const chatText = text.chat;
  const messageInput = () =>
    screen.getByLabelText<HTMLTextAreaElement>(chatText.inputLabel);
  const pickAlpha = async () => {
    await userEvent.click(await screen.findByRole("button", { name: /Alpha/ }));
  };
  const alphaBackend = (hasKey: boolean) => {
    const backend = mockKeys(hasKey);
    backend.models = [{ id: "a/free", name: "Alpha", contextLength: 64000 }];
    return backend;
  };

  it("explains why sending needs a key", async () => {
    alphaBackend(false);
    show();
    await pickAlpha();
    await userEvent.type(messageInput(), "Hello");
    expect(
      (screen.getByRole("button", { name: chatText.send }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByText(chatText.needKey)).toBeTruthy();
  });

  it("streams a reply and then shows the saved message", async () => {
    const backend = alphaBackend(true);
    show();
    await pickAlpha();
    await userEvent.type(messageInput(), "Hello");
    await userEvent.click(screen.getByRole("button", { name: chatText.send }));
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(screen.getAllByText(chatText.thinking).length).toBeGreaterThan(0);
    fireEvent("chat:stream", { chatId: 1, text: "Hi there" });
    expect(await screen.findByText("Hi there")).toBeTruthy();
    fireEvent("chat:done", {
      chatId: 1,
      message: {
        id: 901,
        chatId: 1,
        role: "assistant",
        content: "Hi there",
        createdAt: 1767225600000,
      },
      stopped: false,
    });
    expect(await screen.findByText("Hi there")).toBeTruthy();
    expect(screen.getByRole("button", { name: chatText.send })).toBeTruthy();
    expect(backend.sentTo).toEqual({
      chatId: null,
      modelId: "a/free",
      content: "Hello",
    });
  });

  it("stops a streaming reply on request", async () => {
    const backend = alphaBackend(true);
    show();
    await pickAlpha();
    await userEvent.type(messageInput(), "Hello");
    await userEvent.click(screen.getByRole("button", { name: chatText.send }));
    fireEvent("chat:stream", { chatId: 1, text: "partial" });
    await userEvent.click(
      await screen.findByRole("button", { name: chatText.stop }),
    );
    expect(backend.stopCalls).toBe(1);
  });

  it("keeps the partial reply and shows the error when streaming fails", async () => {
    alphaBackend(true);
    show();
    await pickAlpha();
    await userEvent.type(messageInput(), "Hello");
    await userEvent.click(screen.getByRole("button", { name: chatText.send }));
    fireEvent("chat:stream", { chatId: 1, text: "partial" });
    fireEvent("chat:error", { chatId: 1, code: "offline" });
    expect(await screen.findByText(chatText.errors.offline)).toBeTruthy();
    expect(screen.getByText("partial")).toBeTruthy();
  });

  it("shows the reason and keeps the draft when sending cannot start", async () => {
    const backend = alphaBackend(true);
    backend.sendError = "invalid_key";
    show();
    await pickAlpha();
    await userEvent.type(messageInput(), "Hello");
    await userEvent.click(screen.getByRole("button", { name: chatText.send }));
    expect(await screen.findByText(chatText.errors.invalid_key)).toBeTruthy();
    expect(messageInput().value).toBe("Hello");
  });

  it("opens the most recent chat and starts a new one", async () => {
    const backend = mockKeys(true);
    backend.chats = [
      { id: 7, title: "Falcon meds", createdAt: 1, updatedAt: 2 },
    ];
    backend.messagesByChat = {
      7: [
        {
          id: 50,
          chatId: 7,
          role: "user",
          content: "Saved hello",
          createdAt: 1,
        },
      ],
    };
    show();
    expect(await screen.findByText("Saved hello")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: chatText.newChat }),
    );
    expect(screen.queryByText("Saved hello")).toBeNull();
  });

  const twoChats = (backend: ReturnType<typeof mockKeys>) => {
    backend.chats = [
      { id: 7, title: "Falcon meds", createdAt: 1, updatedAt: 3 },
      { id: 8, title: "Components", createdAt: 1, updatedAt: 2 },
    ];
    backend.messagesByChat = {
      7: [
        {
          id: 50,
          chatId: 7,
          role: "user",
          content: "Old question",
          createdAt: 1,
        },
      ],
      8: [
        {
          id: 51,
          chatId: 8,
          role: "user",
          content: "Chip question",
          createdAt: 1,
        },
      ],
    };
  };
  const openList = async () => {
    await userEvent.click(
      screen.getByRole("button", { name: chatText.allChats }),
    );
  };

  it("lists chats and opens the tapped one", async () => {
    const backend = mockKeys(true);
    twoChats(backend);
    show();
    expect(await screen.findByText("Old question")).toBeTruthy();
    await openList();
    expect(
      await screen.findByRole("button", {
        name: chatText.openChat("Components"),
      }),
    ).toBeTruthy();
    expect(screen.getByText("Falcon meds")).toBeTruthy();
    expect(screen.getByText(chatText.currentlyOpen)).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: chatText.openChat("Components") }),
    );
    expect(await screen.findByText("Chip question")).toBeTruthy();
    expect(screen.queryByText("Old question")).toBeNull();
    expect(
      screen.queryByRole("button", { name: chatText.openChat("Components") }),
    ).toBeNull();
  });

  it("renames a chat from the list, with validation", async () => {
    const backend = mockKeys(true);
    twoChats(backend);
    show();
    expect(await screen.findByText("Old question")).toBeTruthy();
    await openList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.renameChat("Falcon meds"),
      }),
    );
    const input = screen.getByLabelText<HTMLInputElement>(chatText.renameLabel);
    expect(input.value).toBe("Falcon meds");
    await userEvent.clear(input);
    await userEvent.type(input, "x".repeat(201));
    await userEvent.click(
      screen.getByRole("button", { name: chatText.renameSave }),
    );
    expect(await screen.findByText(chatText.renameInvalid)).toBeTruthy();
    await userEvent.clear(input);
    await userEvent.type(input, "Physics questions");
    await userEvent.click(
      screen.getByRole("button", { name: chatText.renameSave }),
    );
    expect(await screen.findByText("Physics questions")).toBeTruthy();
    expect(screen.queryByLabelText(chatText.renameLabel)).toBeNull();
    expect(backend.renamedTo).toEqual({
      chatId: 7,
      title: "Physics questions",
    });
  });

  it("keeps the rename dialog open when saving fails", async () => {
    const backend = mockKeys(true);
    twoChats(backend);
    backend.renameError = "unavailable";
    show();
    expect(await screen.findByText("Old question")).toBeTruthy();
    await openList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.renameChat("Falcon meds"),
      }),
    );
    const input = screen.getByLabelText<HTMLInputElement>(chatText.renameLabel);
    await userEvent.clear(input);
    await userEvent.type(input, "New name");
    await userEvent.click(
      screen.getByRole("button", { name: chatText.renameSave }),
    );
    expect(await screen.findByText(chatText.renameFailed)).toBeTruthy();
    expect(input.value).toBe("New name");
  });

  it("asks before deleting and removes the chat on confirmation", async () => {
    const backend = mockKeys(true);
    twoChats(backend);
    show();
    expect(await screen.findByText("Old question")).toBeTruthy();
    await openList();
    const falconRow = () =>
      screen.getByRole("button", { name: chatText.openChat("Falcon meds") });
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.deleteChat("Falcon meds"),
      }),
    );
    expect(await screen.findByText(chatText.deleteChatTitle)).toBeTruthy();
    expect(
      screen.getByText(chatText.deleteChatDescription("Falcon meds")),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: chatText.cancel }),
    );
    expect(falconRow()).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: chatText.deleteChat("Falcon meds") }),
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.deleteChatConfirm,
      }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole("button", {
          name: chatText.openChat("Falcon meds"),
        }),
      ).toBeNull();
    });
    expect(screen.getByText("Components")).toBeTruthy();
  });

  it("clears the conversation when the open chat is deleted", async () => {
    const backend = mockKeys(true);
    twoChats(backend);
    show();
    expect(await screen.findByText("Old question")).toBeTruthy();
    await openList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.deleteChat("Falcon meds"),
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.deleteChatConfirm,
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: chatText.backToConversation,
      }),
    );
    expect(await screen.findByText(chatText.empty)).toBeTruthy();
    expect(screen.queryByText("Old question")).toBeNull();
  });

  it("loads more chats a page at a time", async () => {
    const backend = mockKeys(true);
    backend.chats = Array.from({ length: 55 }, (_, index) => ({
      id: index + 1,
      title: `Chat ${index + 1}`,
      createdAt: 1,
      updatedAt: 100 - index,
    }));
    show();
    await openList();
    expect(await screen.findByText("Chat 50")).toBeTruthy();
    expect(screen.queryByText("Chat 55")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: chatText.showMoreChats }),
    );
    expect(await screen.findByText("Chat 55")).toBeTruthy();
  });
});

describe("ChatScreen document sharing", () => {
  afterEach(() => {
    eventHandlers.clear();
    cleanup();
    clearMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const docText = text.chat.document;
  const messageInput = () =>
    screen.getByLabelText<HTMLTextAreaElement>(text.chat.inputLabel);

  async function openDocumentChat(
    options: { contextLength?: number; documentText?: string } = {},
  ) {
    const backend = mockKeys(true);
    backend.models = [
      {
        id: "a/free",
        name: "Alpha",
        contextLength: options.contextLength ?? 4000,
      },
    ];
    backend.chats = [
      {
        id: 7,
        title: "book.pdf",
        createdAt: 1767225600000,
        updatedAt: 1767312000000,
      },
    ];
    backend.documents[7] = {
      name: "book.pdf",
      text: options.documentText ?? "Chapter one\n\nIt was a bright day.",
      sharedText: null,
    };
    render(<ChatScreen />);
    await userEvent.click(await screen.findByRole("button", { name: /Alpha/ }));
    expect(await screen.findByText(docText.notSentYet)).toBeTruthy();
    return backend;
  }

  const sendButton = () => screen.getByRole("button", { name: text.chat.send });

  it("asks for consent first and sends nothing when cancelled", async () => {
    const backend = await openDocumentChat();
    await userEvent.type(messageInput(), "What happened?");
    await userEvent.click(sendButton());

    expect(await screen.findByText(docText.shareTitle)).toBeTruthy();
    expect(
      screen.getByText(
        docText.shareAll("Chapter one\n\nIt was a bright day.".length),
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        (content) =>
          content.includes("Chapter one") && content.includes("bright day"),
      ),
    ).toBeTruthy();
    expect(backend.sentTo).toBeNull();
    expect(backend.calls).not.toContain("share_document");
    expect(backend.calls).not.toContain("send_message");

    await userEvent.click(
      screen.getByRole("button", { name: text.chat.cancel }),
    );
    expect(screen.queryByText(docText.shareTitle)).toBeNull();
    expect(messageInput().value).toBe("What happened?");
    expect(backend.sentTo).toBeNull();
    expect(backend.calls).not.toContain("share_document");
    expect(backend.calls).not.toContain("send_message");
  });

  it("shares before sending on confirm, then never asks again", async () => {
    const backend = await openDocumentChat();
    await userEvent.type(messageInput(), "What happened?");
    await userEvent.click(sendButton());
    await userEvent.click(
      await screen.findByRole("button", { name: docText.shareConfirm }),
    );

    await waitFor(() => expect(backend.sentTo).not.toBeNull());
    expect(backend.sentTo).toEqual({
      chatId: 7,
      modelId: "a/free",
      content: "What happened?",
    });
    expect(backend.documents[7]?.sharedText).toBe(
      "Chapter one\n\nIt was a bright day.",
    );
    const shareAt = backend.calls.indexOf("share_document");
    const sendAt = backend.calls.indexOf("send_message");
    expect(shareAt).toBeGreaterThanOrEqual(0);
    expect(sendAt).toBeGreaterThan(shareAt);
    expect(await screen.findByText(docText.shared)).toBeTruthy();

    fireEvent("chat:done", {
      chatId: 7,
      message: {
        id: 902,
        chatId: 7,
        role: "assistant",
        content: "A bright day.",
        createdAt: 1767225600000,
      },
      stopped: false,
    });
    await userEvent.type(messageInput(), "And then?");
    await userEvent.click(sendButton());
    await waitFor(() => expect(backend.sentTo?.content).toBe("And then?"));
    expect(screen.queryByText(docText.shareTitle)).toBeNull();
  });

  it("warns instead of asking when nothing fits", async () => {
    const backend = await openDocumentChat({ contextLength: 40 });
    await userEvent.type(messageInput(), "q".repeat(100));
    await userEvent.click(sendButton());

    expect(await screen.findByText(docText.tooLongForDocument)).toBeTruthy();
    expect(screen.queryByText(docText.shareTitle)).toBeNull();
    expect(backend.sentTo).toBeNull();
    expect(backend.calls).not.toContain("send_message");
  });

  it("previews and shares only the first part of a long document", async () => {
    const longText = `${"a".repeat(700)}\n\n${"b".repeat(2000)}`;
    const backend = await openDocumentChat({
      contextLength: 400,
      documentText: longText,
    });
    await userEvent.type(messageInput(), "q");
    await userEvent.click(sendButton());

    expect(await screen.findByText(docText.sharePart(702, 2702))).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: docText.shareConfirm }),
    );
    await waitFor(() => expect(backend.sentTo).not.toBeNull());
    expect(backend.documents[7]?.sharedText).toBe(`${"a".repeat(700)}\n\n`);
  });

  it("removes the document after confirmation", async () => {
    const backend = await openDocumentChat();
    await userEvent.click(screen.getByRole("button", { name: docText.remove }));
    expect(await screen.findByText(docText.removeTitle)).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: docText.remove });
    await userEvent.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(screen.queryByText(docText.notSentYet)).toBeNull(),
    );
    expect(backend.documents[7]).toBeUndefined();
    expect(backend.calls).toContain("remove_document");
  });
});
