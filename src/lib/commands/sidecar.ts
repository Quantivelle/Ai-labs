import { invoke, isTauri } from "@tauri-apps/api/core";

// All but the last two match SidecarError in src-tauri/src/sidecar.rs.
const sidecarErrorCodes = [
  "desktop_only",
  "busy",
  "invalid_input",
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
  "unavailable",
  "app_required",
  "sidecar_unavailable",
  "sidecar_failed",
  "too_many_steps",
  "cancelled",
  "unknown",
] as const;

export type SidecarErrorCode = (typeof sidecarErrorCodes)[number];

export type SidecarResult<T> =
  { ok: true; value: T } | { ok: false; code: SidecarErrorCode };

export type SidecarStatus = {
  desktopOnly: boolean;
  available: boolean;
  running: boolean;
};

/** One RLM step, as sent by the `sidecar:step` event. */
export type SidecarStep = {
  jobId: number;
  index: number;
  code: string | null;
  output: string;
};

/** The finished answer, as sent by the `sidecar:done` event. */
export type SidecarDone = {
  jobId: number;
  answer: string;
};

/** Why a job ended early, as sent by the `sidecar:error` event. */
export type SidecarErrorEvent = {
  jobId: number;
  code: SidecarErrorCode;
};

const isSidecarStatus = (value: unknown): value is SidecarStatus =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "desktopOnly") === "boolean" &&
  typeof Reflect.get(value, "available") === "boolean" &&
  typeof Reflect.get(value, "running") === "boolean";

async function callSidecar<T>(
  command: string,
  args: Record<string, unknown>,
  isValid: (value: unknown) => value is T,
): Promise<SidecarResult<T>> {
  if (!isTauri()) {
    return { ok: false, code: "app_required" };
  }
  try {
    const value = await invoke<unknown>(command, args);
    if (isValid(value)) {
      return { ok: true, value };
    }
    console.error(`${command} returned an unexpected result.`);
    return { ok: false, code: "unknown" };
  } catch (error) {
    const code = sidecarErrorCodes.find((known) => known === error);
    if (!code) {
      console.error(`${command} failed.`, error);
    }
    return { ok: false, code: code ?? "unknown" };
  }
}

/** Whether this platform has the helper, without starting it. */
export const getSidecarStatus = () =>
  callSidecar("sidecar_status", {}, isSidecarStatus);

/**
 * Starts a step-by-step job in the background and returns its id.
 * Steps and the outcome arrive through sidecar events.
 */
export const runSidecarJob = (
  question: string,
  text: string | null,
  modelId: string,
) =>
  callSidecar(
    "run_sidecar_job",
    { question, text, modelId },
    (value): value is number => typeof value === "number",
  );

/** Asks Rust to stop the running job, if any. */
export async function stopSidecarJob(): Promise<void> {
  if (!isTauri()) {
    return;
  }
  try {
    await invoke("stop_sidecar_job");
  } catch (error) {
    console.error("stop_sidecar_job failed.", error);
  }
}
