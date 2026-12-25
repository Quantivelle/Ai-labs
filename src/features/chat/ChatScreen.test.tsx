import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, render, screen } from "@testing-library/react";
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
      case "list_chats":
        return backend.chats;
      case "list_messages": {
        const args = payload as { chatId: number };
        return backend.messagesByChat[args.chatId] ?? [];
      }
      case "send_message": {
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
});
