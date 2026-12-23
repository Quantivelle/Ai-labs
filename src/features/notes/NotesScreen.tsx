import { AppButton } from "@/components/AppButton";
import { NotReadyNotice } from "@/components/NotReadyNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { text } from "@/text/en";

export function NotesScreen() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 md:p-6">
        <ScreenHeader
          heading={text.notes.heading}
          description={text.notes.description}
        />
        <NotReadyNotice id="notes-not-ready" message={text.notes.notReady} />
        <form
          className="flex flex-1 flex-col gap-4"
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="grid gap-2">
            <Label htmlFor="note-title">{text.notes.titleLabel}</Label>
            <Input
              id="note-title"
              className="h-11"
              placeholder={text.notes.titlePlaceholder}
            />
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="note-body">{text.notes.bodyLabel}</Label>
            <Textarea
              id="note-body"
              className="min-h-40 flex-1"
              placeholder={text.notes.bodyPlaceholder}
            />
          </div>
          <AppButton
            type="submit"
            className="sm:self-start"
            disabled
            aria-describedby="notes-not-ready"
          >
            {text.notes.save}
          </AppButton>
        </form>
      </div>
    </div>
  );
}
