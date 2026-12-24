import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNotes } from "@/features/notes/use-notes";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import { getNote, type Note, type NoteSummary } from "@/lib/commands/notes";
import { text } from "@/text/en";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

type NotesListProps = {
  query: string;
  onQueryChange: (query: string) => void;
  /** Opens a note, or a new one when `note` is null. */
  onEdit: (note: Note | null) => void;
  focusOnOpen: boolean;
};

export function NotesList({
  query,
  onQueryChange,
  onEdit,
  focusOnOpen,
}: NotesListProps) {
  const { notes, hasMore, errorCode, loadMore } = useNotes(query);
  const [openError, setOpenError] = useState<DatabaseErrorCode | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const shownError = openError ?? errorCode;

  // Returning from the editor removes the focused control, so place focus here.
  useEffect(() => {
    if (focusOnOpen) {
      newButton.current?.focus();
    }
  }, [focusOnOpen]);

  async function open(id: number) {
    const result = await getNote(id);
    if (result.ok) {
      onEdit(result.value);
    } else {
      setOpenError(result.code);
    }
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <ScreenHeader
          heading={text.notes.heading}
          description={text.notes.description}
        />
        <AppButton ref={newButton} type="button" onClick={() => onEdit(null)}>
          <Plus aria-hidden="true" />
          {text.notes.create}
        </AppButton>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="note-search">{text.notes.searchLabel}</Label>
        <Input
          id="note-search"
          type="search"
          className="h-11"
          maxLength={200}
          value={query}
          onChange={(event) => {
            setOpenError(null);
            onQueryChange(event.target.value);
          }}
        />
      </div>
      {shownError && <ErrorNotice message={text.notes.errors[shownError]} />}
      {notes && notes.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {notes.map((note) => (
            <li key={note.id}>
              <NoteRow note={note} onOpen={() => void open(note.id)} />
            </li>
          ))}
        </ul>
      )}
      {notes?.length === 0 && (
        <p className="m-auto py-6 text-sm text-muted-foreground" role="status">
          {query.trim() === "" ? text.notes.empty : text.notes.noMatches}
        </p>
      )}
      {hasMore && (
        <AppButton
          type="button"
          variant="outline"
          className="border-input"
          onClick={() => void loadMore()}
        >
          {text.notes.loadMore}
        </AppButton>
      )}
      <p className="mt-auto text-xs text-muted-foreground">
        {text.notes.privacy}
      </p>
    </>
  );
}

type NoteRowProps = { note: NoteSummary; onOpen: () => void };

function NoteRow({ note, onOpen }: NoteRowProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-11 w-full flex-col gap-1 p-3 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="line-clamp-1 font-semibold wrap-anywhere" dir="auto">
        {note.title || text.notes.untitled}
      </span>
      {note.excerpt.trim() !== "" && (
        <span
          className="line-clamp-2 text-sm text-muted-foreground wrap-anywhere"
          dir="auto"
        >
          {note.excerpt}
        </span>
      )}
      <span className="text-xs text-muted-foreground">
        {text.notes.edited(dateFormat.format(note.updatedAt))}
      </span>
    </button>
  );
}
