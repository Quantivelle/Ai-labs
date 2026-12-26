import { FolderOpen, MessagesSquare } from "lucide-react";
import { useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentReader } from "@/features/documents/DocumentReader";
import { createDocumentChat } from "@/lib/commands/chats";
import {
  type DocumentErrorCode,
  type OpenedDocument,
  openDocument,
} from "@/lib/commands/documents";
import { text } from "@/text/en";

export function DocumentsScreen({
  onAskAi,
}: {
  /** Called with the new chat's id after a document chat is created. */
  onAskAi?: (chatId: number) => void;
}) {
  // The number gives each opened file a fresh reader that starts at part 1.
  const [opened, setOpened] = useState<{
    id: number;
    document: OpenedDocument;
  } | null>(null);
  const [errorCode, setErrorCode] = useState<DocumentErrorCode | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [askFailed, setAskFailed] = useState(false);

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

  // Starts a chat titled with the file's name, with the document
  // attached. Nothing is sent to the AI yet; consent comes at send time.
  async function askAi() {
    if (!opened || isAsking) {
      return;
    }
    setIsAsking(true);
    setAskFailed(false);
    const result = await createDocumentChat(
      opened.document.name,
      opened.document.text,
    );
    setIsAsking(false);
    if (result.ok) {
      onAskAi?.(result.value.id);
    } else {
      setAskFailed(true);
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
          <ErrorNotice message={text.documents.errors[errorCode]} />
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
        {opened && onAskAi && (
          <div className="flex flex-col gap-3">
            <div>
              <AppButton
                type="button"
                disabled={isAsking}
                onClick={() => void askAi()}
              >
                <MessagesSquare aria-hidden="true" />
                {isAsking ? text.documents.asking : text.documents.askAi}
              </AppButton>
            </div>
            {askFailed && <ErrorNotice message={text.documents.askFailed} />}
          </div>
        )}
      </div>
    </div>
  );
}
