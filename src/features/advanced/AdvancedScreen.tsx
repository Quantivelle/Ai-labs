import { listen } from "@tauri-apps/api/event";
import {
  FileText,
  FolderOpen,
  Info,
  MonitorSmartphone,
  Play,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FreeModelsSection } from "@/features/chat/FreeModelsSection";
import { useApiKey } from "@/features/chat/use-api-key";
import { useFreeModels } from "@/features/chat/use-free-models";
import { type OpenedDocument, openDocument } from "@/lib/commands/documents";
import {
  getSidecarStatus,
  runSidecarJob,
  type SidecarDone,
  type SidecarErrorCode,
  type SidecarErrorEvent,
  type SidecarStatus,
  type SidecarStep,
  stopSidecarJob,
} from "@/lib/commands/sidecar";
import { text } from "@/text/en";

type DisplayedStep = {
  index: number;
  code: string | null;
  output: string;
};

/**
 * Step-by-step (RLM) runs on the desktop Python helper. On a phone
 * the helper does not exist, so this screen explains instead; the
 * ordinary AI Chat underneath is unaffected either way.
 */
export function AdvancedScreen() {
  const { status: keyStatus } = useApiKey();
  const {
    list,
    errorCode: modelsError,
    busy: modelsBusy,
    updateFailed,
    refresh,
  } = useFreeModels();
  const copy = text.advanced;

  const [sidecar, setSidecar] = useState<SidecarStatus | null>(null);
  const [sidecarChecked, setSidecarChecked] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [attached, setAttached] = useState<OpenedDocument | null>(null);
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<DisplayedStep[]>([]);
  const [answer, setAnswer] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<SidecarErrorCode | null>(null);
  const [stopped, setStopped] = useState(false);
  const jobIdRef = useRef<number | null>(null);

  const selectedModel =
    list?.models.find((model) => model.id === selectedModelId) ?? null;
  const ready = sidecar?.available === true && !sidecar.desktopOnly;
  const canRun =
    ready &&
    keyStatus?.hasKey === true &&
    selectedModel !== null &&
    question.trim() !== "" &&
    !running;
  const hint =
    running || !ready
      ? null
      : keyStatus?.hasKey !== true
        ? copy.needKey
        : selectedModel === null
          ? copy.chooseModel
          : null;

  useEffect(() => {
    let current = true;
    void (async () => {
      const result = await getSidecarStatus();
      if (!current) {
        return;
      }
      setSidecarChecked(true);
      if (result.ok) {
        setSidecar(result.value);
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  // Job events from Rust. Events for another job are ignored.
  useEffect(() => {
    let disposed = false;
    const unlistens: Array<() => void> = [];
    const subscribe = async <T,>(
      name: string,
      handler: (payload: T) => void,
    ) => {
      try {
        const unlisten = await listen<T>(name, (event) =>
          handler(event.payload),
        );
        if (disposed) {
          unlisten();
        } else {
          unlistens.push(unlisten);
        }
      } catch {
        // Outside the app (browser or tests) no events ever arrive.
      }
    };

    void subscribe<SidecarStep>("sidecar:step", (payload) => {
      if (payload.jobId !== jobIdRef.current) {
        return;
      }
      setSteps((previous) =>
        [
          ...previous,
          { index: payload.index, code: payload.code, output: payload.output },
        ].sort((a, b) => a.index - b.index),
      );
    });
    void subscribe<SidecarDone>("sidecar:done", (payload) => {
      if (payload.jobId !== jobIdRef.current) {
        return;
      }
      setAnswer(payload.answer);
      setRunning(false);
    });
    void subscribe<SidecarErrorEvent>("sidecar:error", (payload) => {
      if (payload.jobId !== jobIdRef.current) {
        return;
      }
      setRunning(false);
      if (payload.code === "cancelled") {
        setStopped(true);
      } else {
        setErrorCode(payload.code);
      }
    });
    return () => {
      disposed = true;
      unlistens.forEach((unlisten) => {
        unlisten();
      });
    };
  }, []);

  const attachFile = async () => {
    setAttachBusy(true);
    setAttachError(null);
    const result = await openDocument(text.documents.filterName);
    setAttachBusy(false);
    if (result.status === "opened") {
      setAttached(result.document);
    } else if (result.status === "failed") {
      setAttachError(text.documents.errors[result.code]);
    }
  };

  const run = async () => {
    if (!selectedModel || running) {
      return;
    }
    setSteps([]);
    setAnswer(null);
    setErrorCode(null);
    setStopped(false);
    const result = await runSidecarJob(
      question,
      attached?.text ?? null,
      selectedModel.id,
    );
    if (!result.ok) {
      setErrorCode(result.code);
      return;
    }
    jobIdRef.current = result.value;
    setRunning(true);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 md:p-6">
        <ScreenHeader heading={copy.heading} description={copy.description} />
        {!sidecarChecked ? (
          <p className="text-sm text-muted-foreground">{copy.checking}</p>
        ) : sidecar?.desktopOnly ? (
          <section className="flex flex-col gap-2 rounded-md border border-border p-4">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <MonitorSmartphone aria-hidden="true" className="size-5" />
              {copy.desktopOnlyTitle}
            </h2>
            <p className="text-sm text-muted-foreground">{copy.desktopOnly}</p>
          </section>
        ) : !ready ? (
          <section className="flex flex-col gap-2 rounded-md border border-border p-4">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Info aria-hidden="true" className="size-5" />
              {copy.unavailableTitle}
            </h2>
            <p className="text-sm text-muted-foreground">{copy.unavailable}</p>
          </section>
        ) : (
          <>
            <FreeModelsSection
              list={list}
              errorCode={modelsError}
              busy={modelsBusy}
              updateFailed={updateFailed}
              onRefresh={() => void refresh()}
              selectedId={selectedModel?.id ?? null}
              onSelect={(id) =>
                setSelectedModelId((previous) => (previous === id ? null : id))
              }
            />
            <section className="flex flex-col gap-3">
              <div>
                <Label htmlFor="advanced-question">{copy.questionLabel}</Label>
                <Textarea
                  id="advanced-question"
                  className="mt-2 min-h-11"
                  placeholder={copy.questionPlaceholder}
                  rows={3}
                  value={question}
                  disabled={running}
                  onChange={(event) => setQuestion(event.target.value)}
                  aria-describedby={hint ? "advanced-hint" : undefined}
                />
              </div>
              {attached ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
                  <FileText aria-hidden="true" className="size-5 shrink-0" />
                  <p className="min-w-0 flex-1 truncate text-sm">
                    {copy.attached(attached.name)}
                  </p>
                  <button
                    type="button"
                    aria-label={copy.removeFile}
                    disabled={running}
                    onClick={() => setAttached(null)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                  >
                    <X aria-hidden="true" className="size-5" />
                  </button>
                </div>
              ) : (
                <div>
                  <AppButton
                    type="button"
                    variant="outline"
                    className="border-input focus-visible:ring-ring!"
                    disabled={attachBusy || running}
                    onClick={() => void attachFile()}
                  >
                    <FolderOpen aria-hidden="true" />
                    {attachBusy ? text.documents.opening : copy.attachFile}
                  </AppButton>
                </div>
              )}
              {attachError !== null && <ErrorNotice message={attachError} />}
              <div>
                {running ? (
                  <AppButton
                    type="button"
                    variant="outline"
                    className="border-input focus-visible:ring-ring!"
                    onClick={() => void stopSidecarJob()}
                  >
                    <Square aria-hidden="true" />
                    {copy.stop}
                  </AppButton>
                ) : (
                  <AppButton
                    type="button"
                    disabled={!canRun}
                    onClick={() => void run()}
                  >
                    <Play aria-hidden="true" />
                    {copy.run}
                  </AppButton>
                )}
              </div>
              {hint && (
                <p id="advanced-hint" className="text-sm text-muted-foreground">
                  {hint}
                </p>
              )}
              {running && (
                <p className="text-sm text-muted-foreground">{copy.running}</p>
              )}
            </section>
            <div aria-live="polite" className="flex flex-col gap-4">
              {steps.length > 0 && (
                <section
                  aria-labelledby="advanced-steps-heading"
                  className="flex flex-col gap-3"
                >
                  <h2
                    id="advanced-steps-heading"
                    className="text-base font-semibold"
                  >
                    {copy.stepsHeading}
                  </h2>
                  <ol className="flex flex-col gap-3">
                    {steps.map((step) => (
                      <li
                        key={step.index}
                        className="flex flex-col gap-2 rounded-md border border-border p-3"
                      >
                        <h3 className="text-sm font-semibold">
                          {copy.step(step.index + 1)}
                        </h3>
                        {step.code !== null && (
                          <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap break-words">
                            {step.code}
                          </pre>
                        )}
                        <pre className="rounded-md bg-muted/50 p-3 text-sm whitespace-pre-wrap break-words">
                          {step.output}
                        </pre>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {answer !== null && (
                <section
                  aria-labelledby="advanced-answer-heading"
                  className="flex flex-col gap-2"
                >
                  <h2
                    id="advanced-answer-heading"
                    className="text-base font-semibold"
                  >
                    {copy.finalAnswer}
                  </h2>
                  <p className="rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap break-words">
                    {answer}
                  </p>
                </section>
              )}
              {stopped && (
                <p className="text-sm text-muted-foreground">{copy.stopped}</p>
              )}
              {errorCode !== null && (
                <ErrorNotice message={copy.errors[errorCode]} />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
