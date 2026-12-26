import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdvancedScreen } from "@/features/advanced/AdvancedScreen";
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

/** A stand-in for the Rust sidecar commands, which have their own tests. */
function mockSidecar() {
  const backend = {
    sidecarStatus: { desktopOnly: false, available: true, running: false },
    runArgs: null as null | {
      question: string;
      text: string | null;
      modelId: string;
    },
    stopCalls: 0,
  };

  vi.stubGlobal("isTauri", true);
  mockIPC((command, payload) => {
    switch (command) {
      case "get_openrouter_key_status":
        return { hasKey: true, storage: "secure" };
      case "list_free_models":
        return {
          models: [{ id: "a/free", name: "Alpha", contextLength: 64000 }],
          fetchedAt: 1767225600000,
          stale: false,
          updated: false,
        };
      case "sidecar_status":
        return backend.sidecarStatus;
      case "run_sidecar_job":
        backend.runArgs = payload as typeof backend.runArgs;
        return 5;
      case "stop_sidecar_job":
        backend.stopCalls += 1;
        return null;
      case "open_document":
        return { name: "notes.txt", text: "Hello file" };
      default:
        return Promise.reject(`unexpected command ${command}`);
    }
  });
  return backend;
}

const copy = text.advanced;
const questionInput = () =>
  screen.getByLabelText<HTMLTextAreaElement>(copy.questionLabel);

async function showReady() {
  const backend = mockSidecar();
  render(<AdvancedScreen />);
  await userEvent.click(await screen.findByRole("button", { name: /Alpha/ }));
  return backend;
}

async function startRun() {
  await userEvent.type(questionInput(), "Count the words");
  await userEvent.click(screen.getByRole("button", { name: copy.run }));
  expect(await screen.findByRole("button", { name: copy.stop })).toBeTruthy();
}

describe("AdvancedScreen", () => {
  afterEach(() => {
    eventHandlers.clear();
    cleanup();
    clearMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the desktop-only notice on mobile", async () => {
    const backend = mockSidecar();
    backend.sidecarStatus = {
      desktopOnly: true,
      available: false,
      running: false,
    };
    render(<AdvancedScreen />);
    expect(await screen.findByText(copy.desktopOnlyTitle)).toBeTruthy();
    expect(screen.getByText(copy.desktopOnly)).toBeTruthy();
    expect(screen.queryByLabelText(copy.questionLabel)).toBeNull();
  });

  it("explains when the helper program is missing", async () => {
    const backend = mockSidecar();
    backend.sidecarStatus = {
      desktopOnly: false,
      available: false,
      running: false,
    };
    render(<AdvancedScreen />);
    expect(await screen.findByText(copy.unavailableTitle)).toBeTruthy();
  });

  it("runs a job and shows its steps and answer", async () => {
    const backend = await showReady();
    await startRun();
    expect(backend.runArgs).toEqual({
      question: "Count the words",
      text: null,
      modelId: "a/free",
    });

    fireEvent("sidecar:step", {
      jobId: 5,
      index: 0,
      code: "print(len(DATA))",
      output: "42",
    });
    expect(await screen.findByText(copy.step(1))).toBeTruthy();
    expect(screen.getByText("print(len(DATA))")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();

    fireEvent("sidecar:done", { jobId: 5, answer: "Forty-two words." });
    expect(await screen.findByText("Forty-two words.")).toBeTruthy();
    expect(screen.getByText(copy.finalAnswer)).toBeTruthy();
  });

  it("attaches a file's text to the run", async () => {
    const backend = await showReady();
    await userEvent.click(
      screen.getByRole("button", { name: copy.attachFile }),
    );
    expect(await screen.findByText(copy.attached("notes.txt"))).toBeTruthy();
    await startRun();
    expect(backend.runArgs?.text).toBe("Hello file");
  });

  it("stops a running job and says so plainly", async () => {
    await showReady();
    await startRun();
    await userEvent.click(screen.getByRole("button", { name: copy.stop }));
    fireEvent("sidecar:error", { jobId: 5, code: "cancelled" });
    expect(await screen.findByText(copy.stopped)).toBeTruthy();
  });

  it("shows a plain error when a job fails", async () => {
    await showReady();
    await startRun();
    fireEvent("sidecar:error", { jobId: 5, code: "rate_limited" });
    expect(await screen.findByText(copy.errors.rate_limited)).toBeTruthy();
  });

  it("ignores events for another job", async () => {
    await showReady();
    await startRun();
    fireEvent("sidecar:done", { jobId: 99, answer: "Not ours." });
    await waitFor(() => expect(screen.queryByText("Not ours.")).toBeNull());
    expect(screen.queryByText(copy.finalAnswer)).toBeNull();
  });
});
