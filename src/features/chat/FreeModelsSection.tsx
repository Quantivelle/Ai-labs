import { Bot } from "lucide-react";
import { useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { useFreeModels } from "@/features/chat/use-free-models";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import { text } from "@/text/en";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const PAGE_SIZE = 20;

/** Shows the models OpenRouter currently lists at $0, from the saved cache. */
export function FreeModelsSection() {
  const { list, errorCode, busy, updateFailed, refresh } = useFreeModels();
  const [shown, setShown] = useState(PAGE_SIZE);
  const freeModels = text.chat.freeModels;

  const errorMessage = (code: DatabaseErrorCode) =>
    code === "unavailable" || code === "app_required" || code === "unknown"
      ? freeModels.errors[code]
      : freeModels.errors.unknown;

  return (
    <section
      aria-labelledby="free-models-heading"
      className="flex flex-col gap-3 rounded-md border border-border p-4"
    >
      <h2
        id="free-models-heading"
        className="flex items-center gap-2 text-base font-semibold"
      >
        <Bot aria-hidden="true" className="size-5" />
        {freeModels.heading}
      </h2>
      <p className="text-sm text-muted-foreground">{freeModels.description}</p>
      {errorCode !== null && list === null ? (
        <ErrorNotice message={errorMessage(errorCode)} />
      ) : list === null ? (
        <p className="text-sm text-muted-foreground">{freeModels.loading}</p>
      ) : (
        <>
          {updateFailed && <ErrorNotice message={freeModels.updateFailed} />}
          {!updateFailed && errorCode !== null && (
            <ErrorNotice message={errorMessage(errorCode)} />
          )}
          <p className="text-sm">
            {list.models.length > 0
              ? freeModels.count(list.models.length)
              : freeModels.noneYet}{" "}
            {list.fetchedAt > 0 &&
              freeModels.updated(dateFormat.format(new Date(list.fetchedAt)))}
          </p>
          {list.stale && list.fetchedAt > 0 && (
            <p className="text-sm text-muted-foreground">{freeModels.stale}</p>
          )}
          {list.models.length > 0 && (
            <>
              <ul className="flex flex-col gap-1 text-sm">
                {list.models.slice(0, shown).map((model) => (
                  <li key={model.id} className="flex flex-wrap gap-x-2">
                    <span>{model.name}</span>
                    <span className="text-muted-foreground">
                      {freeModels.tokens(model.contextLength)}
                    </span>
                  </li>
                ))}
              </ul>
              {shown < list.models.length && (
                <div>
                  <AppButton
                    variant="outline"
                    className="border-input focus-visible:ring-ring!"
                    onClick={() => setShown(shown + PAGE_SIZE)}
                  >
                    {freeModels.showMore}
                  </AppButton>
                </div>
              )}
            </>
          )}
          <div>
            <AppButton
              variant="outline"
              className="border-input focus-visible:ring-ring!"
              onClick={() => void refresh()}
              disabled={busy}
            >
              {busy ? freeModels.refreshing : freeModels.refresh}
            </AppButton>
          </div>
        </>
      )}
    </section>
  );
}
