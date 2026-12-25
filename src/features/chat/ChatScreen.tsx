import { KeyRound, Send } from "lucide-react";
import { useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorNotice } from "@/components/ErrorNotice";
import { InputDialog } from "@/components/InputDialog";
import { NotReadyNotice } from "@/components/NotReadyNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FreeModelsSection } from "@/features/chat/FreeModelsSection";
import { looksLikeApiKey, useApiKey } from "@/features/chat/use-api-key";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import { text } from "@/text/en";

export function ChatScreen() {
  const { status, errorCode, busy, save, remove } = useApiKey();
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [keyError, setKeyError] = useState<string | undefined>(undefined);
  const [removeOpen, setRemoveOpen] = useState(false);
  const apiKey = text.chat.apiKey;

  const submitKey = async (value: string) => {
    if (!looksLikeApiKey(value)) {
      setKeyError(apiKey.errors.invalid_input);
      return;
    }
    setKeyError(undefined);
    const code = await save(value);
    if (code === null) {
      setKeyDialogOpen(false);
    } else {
      setKeyError(keyErrorMessage(code));
    }
  };

  const keyErrorMessage = (code: DatabaseErrorCode) =>
    code === "invalid_input" ||
    code === "unavailable" ||
    code === "app_required" ||
    code === "unknown"
      ? apiKey.errors[code]
      : apiKey.errors.unknown;

  const confirmRemove = async () => {
    setRemoveOpen(false);
    await remove();
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-6">
        <ScreenHeader
          heading={text.chat.heading}
          description={text.chat.description}
        />
        <section
          aria-labelledby="api-key-heading"
          className="flex flex-col gap-3 rounded-md border border-border p-4"
        >
          <h2
            id="api-key-heading"
            className="flex items-center gap-2 text-base font-semibold"
          >
            <KeyRound aria-hidden="true" className="size-5" />
            {apiKey.heading}
          </h2>
          {errorCode !== null && status === null ? (
            <ErrorNotice message={keyErrorMessage(errorCode)} />
          ) : status === null ? (
            <p className="text-sm text-muted-foreground">{apiKey.checking}</p>
          ) : status.hasKey ? (
            <>
              <p className="text-sm">
                {status.storage === "session"
                  ? apiKey.sessionOnly
                  : apiKey.saved}
              </p>
              <div className="flex flex-wrap gap-2">
                <AppButton
                  variant="outline"
                  className="border-input focus-visible:ring-ring!"
                  onClick={() => {
                    setKeyError(undefined);
                    setKeyDialogOpen(true);
                  }}
                  disabled={busy}
                >
                  {apiKey.replace}
                </AppButton>
                <AppButton
                  variant="destructive"
                  // The stock colors have too little contrast in dark mode.
                  className="bg-destructive! text-background! focus-visible:ring-ring!"
                  onClick={() => setRemoveOpen(true)}
                  disabled={busy}
                >
                  {apiKey.remove}
                </AppButton>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm">{apiKey.notSet}</p>
              <div>
                <AppButton
                  onClick={() => {
                    setKeyError(undefined);
                    setKeyDialogOpen(true);
                  }}
                  disabled={busy}
                >
                  {apiKey.add}
                </AppButton>
              </div>
            </>
          )}
        </section>
        <FreeModelsSection />
        <NotReadyNotice id="chat-not-ready" message={text.chat.notReady} />
        <p className="m-auto py-6 text-sm text-muted-foreground">
          {text.chat.empty}
        </p>
      </div>
      <form
        className="border-t border-border p-4 md:px-6"
        onSubmit={(event) => event.preventDefault()}
      >
        <Label htmlFor="chat-message">{text.chat.inputLabel}</Label>
        <div className="mt-2 flex items-end gap-2">
          <Textarea
            id="chat-message"
            className="max-h-32 min-h-11"
            placeholder={text.chat.inputPlaceholder}
            rows={1}
          />
          <AppButton type="submit" disabled aria-describedby="chat-not-ready">
            <Send aria-hidden="true" />
            {text.chat.send}
          </AppButton>
        </div>
      </form>
      {keyDialogOpen && (
        <InputDialog
          title={status?.hasKey ? apiKey.replaceTitle : apiKey.addTitle}
          description={apiKey.description}
          label={apiKey.inputLabel}
          placeholder={apiKey.placeholder}
          confirmLabel={apiKey.save}
          cancelLabel={apiKey.cancel}
          showLabel={apiKey.show}
          hideLabel={apiKey.hide}
          secret
          error={keyError}
          busy={busy}
          onConfirm={(value) => void submitKey(value)}
          onClose={() => setKeyDialogOpen(false)}
        />
      )}
      {removeOpen && (
        <ConfirmDialog
          title={apiKey.removeTitle}
          description={apiKey.removeDescription}
          confirmLabel={apiKey.remove}
          cancelLabel={apiKey.cancel}
          onConfirm={() => void confirmRemove()}
          onCancel={() => setRemoveOpen(false)}
        />
      )}
    </div>
  );
}
