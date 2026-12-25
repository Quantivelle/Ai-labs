import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatScreen } from "@/features/chat/ChatScreen";
import { text } from "@/text/en";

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
});
