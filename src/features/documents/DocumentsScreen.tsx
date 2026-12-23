import { FolderOpen } from "lucide-react";
import { AppButton } from "@/components/AppButton";
import { NotReadyNotice } from "@/components/NotReadyNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Card, CardContent } from "@/components/ui/card";
import { text } from "@/text/en";

export function DocumentsScreen() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 md:p-6">
        <ScreenHeader
          heading={text.documents.heading}
          description={text.documents.description}
        />
        <NotReadyNotice
          id="documents-not-ready"
          message={text.documents.notReady}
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
            <AppButton
              type="button"
              disabled
              aria-describedby="documents-not-ready"
            >
              <FolderOpen aria-hidden="true" />
              {text.documents.choose}
            </AppButton>
          </CardContent>
        </Card>
        <section
          aria-label={text.documents.readerLabel}
          className="flex min-h-40 flex-1 items-center justify-center rounded-md border border-border p-4"
        >
          <p className="text-sm text-muted-foreground">
            {text.documents.empty}
          </p>
        </section>
      </div>
    </div>
  );
}
