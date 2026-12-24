import { ArrowLeft, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorNotice } from "@/components/ErrorNotice";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import {
  createNote,
  deleteNote,
  type Note,
  updateNote,
} from "@/lib/commands/notes";
import { useBackButton } from "@/lib/use-back-button";
import { text } from "@/text/en";

type NoteEditorProps = {
  note: Note | null;
  onClose: () => void;
  onNeedsAttention: () => void;
};

export function NoteEditor({
  note,
  onClose,
  onNeedsAttention,
}: NoteEditorProps) {
  const [saved, setSaved] = useState({
    id: note?.id ?? null,
    title: note?.title ?? "",
    body: note?.body ?? "",
  });
  const [title, setTitle] = useState(saved.title);
  const [body, setBody] = useState(saved.body);
  const [isBusy, setIsBusy] = useState(false);
  const [wasSaved, setWasSaved] = useState(false);
  const [errorCode, setErrorCode] = useState<DatabaseErrorCode | null>(null);
  const [question, setQuestion] = useState<"delete" | "discard" | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const isChanged = title !== saved.title || body !== saved.body;
  const isEmpty = title.trim() === "" && body.trim() === "";
  const isNew = saved.id === null;

  function leave() {
    if (isChanged) {
      setQuestion("discard");
    } else {
      onClose();
    }
  }

  useBackButton(() => {
    if (question) {
      setQuestion(null);
      return;
    }
    if (isChanged) {
      onNeedsAttention();
    }
    leave();
  });

  // A new note is ready for typing. An existing one does not open the keyboard.
  const opensNewNote = note === null;
  useEffect(() => {
    (opensNewNote ? titleInput : heading).current?.focus();
  }, [opensNewNote]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (isBusy || isEmpty || !isChanged) {
      return;
    }
    setIsBusy(true);
    setErrorCode(null);
    const result =
      saved.id === null
        ? await createNote(title, body)
        : await updateNote(saved.id, title, body);
    setIsBusy(false);

    if (result.ok) {
      // Compare with what was sent, so text typed while saving stays unsaved.
      setSaved({ id: result.value.id, title, body });
      setWasSaved(true);
    } else {
      setErrorCode(result.code);
    }
  }

  async function remove(id: number) {
    setQuestion(null);
    setIsBusy(true);
    setErrorCode(null);
    const result = await deleteNote(id);
    setIsBusy(false);

    if (result.ok || result.code === "not_found") {
      onClose();
    } else {
      setErrorCode(result.code);
    }
  }

  return (
    <form className="flex flex-1 flex-col gap-4" onSubmit={save}>
      <div className="flex items-center gap-2">
        <AppButton
          type="button"
          variant="ghost"
          aria-label={text.notes.back}
          onClick={leave}
        >
          <ArrowLeft aria-hidden="true" />
        </AppButton>
        <h1
          ref={heading}
          tabIndex={-1}
          className="flex-1 text-xl font-semibold outline-none"
        >
          {isNew ? text.notes.newHeading : text.notes.editHeading}
        </h1>
        {!isNew && (
          <AppButton
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={isBusy}
            onClick={() => setQuestion("delete")}
          >
            <Trash2 aria-hidden="true" />
            {text.notes.delete}
          </AppButton>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="note-title">{text.notes.titleLabel}</Label>
        <Input
          ref={titleInput}
          id="note-title"
          className="h-11"
          dir="auto"
          maxLength={200}
          placeholder={text.notes.titlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <Label htmlFor="note-body">{text.notes.bodyLabel}</Label>
        <Textarea
          id="note-body"
          className="min-h-40 flex-1"
          dir="auto"
          placeholder={text.notes.bodyPlaceholder}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
      {errorCode && <ErrorNotice message={text.notes.errors[errorCode]} />}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <AppButton type="submit" disabled={isBusy || isEmpty || !isChanged}>
          {text.notes.save}
        </AppButton>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {isChanged ? text.notes.unsaved : wasSaved ? text.notes.saved : ""}
        </p>
      </div>
      {question === "discard" && (
        <ConfirmDialog
          title={text.notes.discardTitle}
          description={text.notes.discardDescription}
          confirmLabel={text.notes.discard}
          cancelLabel={text.notes.keepEditing}
          onConfirm={onClose}
          onCancel={() => setQuestion(null)}
        />
      )}
      {question === "delete" && saved.id !== null && (
        <ConfirmDialog
          title={text.notes.deleteTitle}
          description={text.notes.deleteDescription}
          confirmLabel={text.notes.delete}
          cancelLabel={text.notes.cancel}
          onConfirm={() => saved.id !== null && void remove(saved.id)}
          onCancel={() => setQuestion(null)}
        />
      )}
    </form>
  );
}
