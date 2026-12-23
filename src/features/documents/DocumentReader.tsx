import { useMemo, useRef, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { splitIntoParts } from "@/features/documents/split-into-parts";
import type { OpenedDocument } from "@/lib/commands/documents";
import { text } from "@/text/en";

type DocumentReaderProps = { document: OpenedDocument };

export function DocumentReader({ document }: DocumentReaderProps) {
  const parts = useMemo(() => splitIntoParts(document.text), [document.text]);
  const [index, setIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  function showPart(next: number) {
    setIndex(next);
    // Return to the top, for both sighted and screen reader users.
    heading.current?.focus();
  }

  return (
    <article className="flex flex-col gap-4 rounded-md border border-border p-4">
      <h2
        ref={heading}
        tabIndex={-1}
        className="font-semibold wrap-anywhere outline-none"
      >
        {document.name}
      </h2>
      {document.text === "" ? (
        <p className="text-sm text-muted-foreground">
          {text.documents.emptyFile}
        </p>
      ) : (
        <div dir="auto" className="whitespace-pre-wrap wrap-anywhere">
          {parts[index]}
        </div>
      )}
      {parts.length > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
          <AppButton
            type="button"
            variant="outline"
            className="border-input"
            disabled={index === 0}
            onClick={() => showPart(index - 1)}
          >
            {text.documents.previous}
          </AppButton>
          <p className="text-center text-sm" aria-live="polite">
            {text.documents.part(index + 1, parts.length)}
          </p>
          <AppButton
            type="button"
            variant="outline"
            className="border-input"
            disabled={index === parts.length - 1}
            onClick={() => showPart(index + 1)}
          >
            {text.documents.next}
          </AppButton>
        </div>
      )}
    </article>
  );
}
