import { useMemo, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { splitIntoParts } from "@/features/documents/split-into-parts";
import { text } from "@/text/en";

type ShareDocumentDialogProps = {
  /** The document's file name. */
  name: string;
  /** The document's full text, for the character counts. */
  fullText: string;
  /** The exact prefix that will be sent; this is what gets previewed. */
  sharedText: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Consent before a document is shared with the model. Shows exactly the
 * prefix that will be sent, one screen-sized part at a time so a large
 * document cannot freeze the screen, and says plainly that the text
 * leaves the device. Render it only while it is open.
 */
export function ShareDocumentDialog({
  name,
  fullText,
  sharedText,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ShareDocumentDialogProps) {
  const shared = text.chat.document;
  const parts = useMemo(() => splitIntoParts(sharedText), [sharedText]);
  const [partIndex, setPartIndex] = useState(0);
  const wholeDocument = sharedText.length >= fullText.length;

  const requestClose = () => {
    if (!busy) {
      onCancel();
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          requestClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="border-border"
        onEscapeKeyDown={(event) => busy && event.preventDefault()}
        onInteractOutside={(event) => busy && event.preventDefault()}
      >
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{shared.shareTitle}</DialogTitle>
            <DialogDescription>
              {shared.shareDescription(name)}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm font-medium">
            {wholeDocument
              ? shared.shareAll(fullText.length)
              : shared.sharePart(sharedText.length, fullText.length)}
          </p>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{shared.previewLabel}</p>
            <section
              aria-label={shared.previewLabel}
              className="max-h-64 overflow-y-auto rounded-md border border-border bg-muted/40 p-3"
            >
              <p className="whitespace-pre-wrap break-words text-sm">
                {parts[partIndex]}
              </p>
            </section>
            {parts.length > 1 && (
              <div className="flex items-center justify-between gap-2">
                <AppButton
                  type="button"
                  variant="outline"
                  className="border-input focus-visible:ring-ring!"
                  disabled={busy || partIndex === 0}
                  onClick={() => setPartIndex((index) => index - 1)}
                >
                  {shared.previousPart}
                </AppButton>
                <p className="text-sm text-muted-foreground">
                  {shared.part(partIndex + 1, parts.length)}
                </p>
                <AppButton
                  type="button"
                  variant="outline"
                  className="border-input focus-visible:ring-ring!"
                  disabled={busy || partIndex >= parts.length - 1}
                  onClick={() => setPartIndex((index) => index + 1)}
                >
                  {shared.nextPart}
                </AppButton>
              </div>
            )}
          </div>
          <ul className="list-inside list-disc text-sm text-muted-foreground">
            {shared.shareWarnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          {error !== null && <ErrorNotice message={error} />}
          <DialogFooter>
            <AppButton
              type="button"
              variant="outline"
              className="border-input focus-visible:ring-ring!"
              disabled={busy}
              onClick={requestClose}
            >
              {text.chat.cancel}
            </AppButton>
            <AppButton type="button" disabled={busy} onClick={onConfirm}>
              {shared.shareConfirm}
            </AppButton>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
