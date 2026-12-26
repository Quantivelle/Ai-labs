import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorNotice } from "@/components/ErrorNotice";
import { InputDialog } from "@/components/InputDialog";
import type { Chat } from "@/lib/commands/chats";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import { text } from "@/text/en";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const MAX_TITLE_CHARS = 200;

type ChatListViewProps = {
  chats: Chat[];
  loadError: DatabaseErrorCode | null;
  loading: boolean;
  hasMore: boolean;
  openChatId: number | null;
  onBack: () => void;
  onRetry: () => void;
  onOpen: (id: number) => void;
  onShowMore: () => void;
  onRename: (id: number, title: string) => Promise<DatabaseErrorCode | null>;
  onDelete: (id: number) => Promise<DatabaseErrorCode | null>;
};

/** All saved chats, newest activity first, one page at a time. */
export function ChatListView({
  chats,
  loadError,
  loading,
  hasMore,
  openChatId,
  onBack,
  onRetry,
  onOpen,
  onShowMore,
  onRename,
  onDelete,
}: ChatListViewProps) {
  const listText = text.chat;
  const [renameTarget, setRenameTarget] = useState<Chat | null>(null);
  const [renameError, setRenameError] = useState<string | undefined>(undefined);
  const [renameBusy, setRenameBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const submitRename = async (value: string) => {
    if (!renameTarget) {
      return;
    }
    const title = value.trim();
    if (title === "" || [...title].length > MAX_TITLE_CHARS) {
      setRenameError(listText.renameInvalid);
      return;
    }
    setRenameBusy(true);
    const code = await onRename(renameTarget.id, title);
    setRenameBusy(false);
    if (code === null) {
      setRenameTarget(null);
      setRenameError(undefined);
    } else {
      setRenameError(listText.renameFailed);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) {
      return;
    }
    setDeleteBusy(true);
    const code = await onDelete(deleteTarget.id);
    setDeleteBusy(false);
    setDeleteTarget(null);
    if (code !== null) {
      setActionError(listText.deleteFailed);
    }
  };

  return (
    <section
      aria-labelledby="all-chats-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex items-center gap-2">
        <AppButton
          variant="outline"
          className="border-input focus-visible:ring-ring!"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" />
          {listText.backToConversation}
        </AppButton>
        <h2 id="all-chats-heading" className="text-base font-semibold">
          {listText.allChats}
        </h2>
      </div>
      {loadError !== null && (
        <>
          <ErrorNotice message={listText.chatsLoadFailed} />
          <div>
            <AppButton
              variant="outline"
              className="border-input focus-visible:ring-ring!"
              onClick={onRetry}
              disabled={loading}
            >
              {listText.retry}
            </AppButton>
          </div>
        </>
      )}
      {actionError !== null && <ErrorNotice message={actionError} />}
      {loadError === null && chats.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {loading ? listText.chatsLoading : listText.chatsEmpty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {chats.map((chat) => (
            <li
              key={chat.id}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1"
            >
              <button
                type="button"
                aria-label={listText.openChat(chat.title)}
                onClick={() => onOpen(chat.id)}
                className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-md px-2 py-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">
                    {chat.title}
                  </span>
                  {chat.id === openChatId && (
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {listText.currentlyOpen}
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {dateFormat.format(new Date(chat.updatedAt))}
                </span>
              </button>
              <AppButton
                variant="outline"
                className="min-h-11 min-w-11 border-input px-2 focus-visible:ring-ring!"
                aria-label={listText.renameChat(chat.title)}
                onClick={() => {
                  setRenameError(undefined);
                  setRenameTarget(chat);
                }}
              >
                <Pencil aria-hidden="true" />
              </AppButton>
              <AppButton
                variant="outline"
                className="min-h-11 min-w-11 border-input px-2 focus-visible:ring-ring!"
                aria-label={listText.deleteChat(chat.title)}
                onClick={() => setDeleteTarget(chat)}
              >
                <Trash2 aria-hidden="true" />
              </AppButton>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div>
          <AppButton
            variant="outline"
            className="border-input focus-visible:ring-ring!"
            onClick={onShowMore}
            disabled={loading}
          >
            {listText.showMoreChats}
          </AppButton>
        </div>
      )}
      {renameTarget && (
        <InputDialog
          title={listText.renameTitle}
          description={listText.renameDescription}
          label={listText.renameLabel}
          initialValue={renameTarget.title}
          confirmLabel={listText.renameSave}
          cancelLabel={listText.cancel}
          error={renameError}
          busy={renameBusy}
          onConfirm={(value) => void submitRename(value)}
          onClose={() => {
            setRenameTarget(null);
            setRenameError(undefined);
          }}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title={listText.deleteChatTitle}
          description={listText.deleteChatDescription(deleteTarget.title)}
          confirmLabel={listText.deleteChatConfirm}
          cancelLabel={listText.cancel}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
