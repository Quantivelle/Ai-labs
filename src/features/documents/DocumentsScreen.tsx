import { CircleAlert, FolderOpen } from "lucide-react";
import { useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentReader } from "@/features/documents/DocumentReader";
import {
  type DocumentErrorCode,
  type OpenedDocument,
  openDocument,
} from "@/lib/commands/documents";
import { text } from "@/text/en";

export function DocumentsScreen() {
  // The number gives each opened file a fresh reader that starts at part 1.
  const [opened, setOpened] = useState<{
    id: number;
    document: OpenedDocument;
  } | null>(null);
  const [errorCode, setErrorCode] = useState<DocumentErrorCode | null>(null);
  const [isOpening, setIsOpening] = useState(false);

  async function chooseFile() {
    setIsOpening(true);
    setErrorCode(null);
    const result = await openDocument(text.documents.filterName);
    setIsOpening(false);

    if (result.status === "opened") {
      setOpened((previous) => ({
        id: (previous?.id ?? 0) + 1,
        document: result.document,
      }));
    } else if (result.status === "failed") {
      setErrorCode(result.code);
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 md:p-6">
        <ScreenHeader
          heading={text.documents.heading}
          description={text.documents.description}
        />
        <Card className="border-border py-4 shadow-none">
          <CardContent className="flex flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">
                {text.documents.formatsHeading}
              </h2>
              <ul className="mt-2 list-inside list-disc text-sm text-muted-foreground">
                {text.documents.formats.map((format) => (
                  <li key={format}>{format}</li>
                ))}
              </ul>
            </div>
            <AppButton type="button" disabled={isOpening} onClick={chooseFile}>
              <FolderOpen aria-hidden="true" />
              {isOpening ? text.documents.opening : text.documents.choose}
            </AppButton>
          </CardContent>
        </Card>
        {errorCode && (
          <div
            role="alert"
            className="flex gap-3 rounded-md border border-destructive p-3 text-sm text-destructive"
          >
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <p>{text.documents.errors[errorCode]}</p>
          </div>
        )}
        {opened ? (
          <DocumentReader key={opened.id} document={opened.document} />
        ) : (
          <div className="flex min-h-40 flex-1 items-center justify-center rounded-md border border-border p-4">
            <p className="text-sm text-muted-foreground">
              {text.documents.empty}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
