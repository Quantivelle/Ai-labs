import { useState } from "react";
import { NoteEditor } from "@/features/notes/NoteEditor";
import { NotesList } from "@/features/notes/NotesList";
import type { Note } from "@/lib/commands/notes";

type NotesScreenProps = {
  /** Shows this screen when it must ask something while another one is open. */
  onNeedsAttention: () => void;
};

export function NotesScreen({ onNeedsAttention }: NotesScreenProps) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ note: Note | null } | null>(null);
  const [hasClosedEditor, setHasClosedEditor] = useState(false);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 md:p-6">
        {editing ? (
          <NoteEditor
            note={editing.note}
            onNeedsAttention={onNeedsAttention}
            onClose={() => {
              setEditing(null);
              setHasClosedEditor(true);
            }}
          />
        ) : (
          <NotesList
            query={query}
            onQueryChange={setQuery}
            onEdit={(note) => setEditing({ note })}
            focusOnOpen={hasClosedEditor}
          />
        )}
      </div>
    </div>
  );
}
