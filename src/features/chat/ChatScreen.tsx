import { KeyRound, Send, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/AppButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorNotice } from "@/components/ErrorNotice";
import { InputDialog } from "@/components/InputDialog";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ChatErrorCode } from "@/lib/commands/chat";
import {
  type DocumentAttachment,
  getDocument,
  removeDocument,
  shareDocument,
} from "@/lib/commands/chats";
import type { DatabaseErrorCode } from "@/lib/commands/database";
import { useBackButton } from "@/lib/use-back-button";
import { text } from "@/text/en";
import { ChatListView } from "./ChatListView";
import { DocumentAttachmentCard } from "./DocumentAttachmentCard";
import { sharedPrefix } from "./document-sharing";
import { FreeModelsSection } from "./FreeModelsSection";
import { ShareDocumentDialog } from "./ShareDocumentDialog";
import { looksLikeApiKey, useApiKey } from "./use-api-key";
import { useChat } from "./use-chat";
import { useChatList } from "./use-chat-list";
import { useFreeModels } from "./use-free-models";

type ChatScreenProps = {
  /** A chat to open on arrival, e.g. just created from a document. */
  chatRequest?: { id: number; nonce: number } | null;
  onChatRequestHandled?: () => void;
};

export function ChatScreen({
  chatRequest = null,
  onChatRequestHandled,
}: ChatScreenProps) {
  const { status, errorCode, busy, save, remove } = useApiKey();
  const {
    list,
    errorCode: modelsError,
    busy: modelsBusy,
    updateFailed,
    refresh,
  } = useFreeModels();
  const chat = useChat();
  const chatList = useChatList();
  const [view, setView] = useState<"conversation" | "list">("conversation");
  useBackButton(() => {
    if (view === "list") {
      setView("conversation");
    }
  });
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [keyError, setKeyError] = useState<string | undefined>(undefined);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<DocumentAttachment | null>(null);
  const [shareText, setShareText] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [removeDocOpen, setRemoveDocOpen] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const handledRequest = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const apiKey = text.chat.apiKey;
  const chatText = text.chat;

  const selectedModel =
    list?.models.find((model) => model.id === selectedModelId) ?? null;
  const generating = chat.phase !== "idle";
  const canSend =
    status?.hasKey === true &&
    selectedModel !== null &&
    draft.trim() !== "" &&
    !generating;
  const hint = generating
    ? null
    : status === null
      ? null
      : !status.hasKey
        ? chatText.needKey
        : selectedModel === null
          ? chatText.chooseModel
          : null;

  const submitKey = async (value: string) => {
    if (!looksLikeApiKey(value)) {
      setKeyError(apiKey.errors.invalid_input);
      return;
    }
    setKeyError(undefined);
    const code = await save(value);
    if (code === null) {
      setKeyDialogOpen(false);
    } else {
      setKeyError(keyErrorMessage(code));
    }
  };

  const keyErrorMessage = (code: DatabaseErrorCode) =>
    code === "invalid_input" ||
    code === "unavailable" ||
    code === "app_required" ||
    code === "unknown"
      ? apiKey.errors[code]
      : apiKey.errors.unknown;

  const chatErrorMessage = (code: ChatErrorCode) =>
    chatText.errors[code] ?? chatText.errors.unknown;

  const confirmRemove = async () => {
    setRemoveOpen(false);
    await remove();
  };

  const sendDraft = async () => {
    if (!selectedModel || generating) {
      return;
    }
    const accepted = await chat.send(draft, selectedModel.id);
    if (accepted) {
      setDraft("");
    }
  };

  const submitMessage = async () => {
    if (!selectedModel || generating) {
      return;
    }
    setDocNotice(null);
    // The first message with an unshared document asks for consent
    // instead of sending. The question stays in the composer meanwhile.
    if (attachment !== null && attachment.sharedText === null) {
      const prefix = sharedPrefix(
        attachment.name,
        attachment.text,
        draft,
        selectedModel.contextLength,
      );
      if (prefix.trim() === "") {
        setDocNotice(chatText.document.tooLongForDocument);
        return;
      }
      setShareText(prefix);
      setShareError(null);
      setShareOpen(true);
      return;
    }
    await sendDraft();
  };

  const confirmShare = async () => {
    if (chat.chatId === null || attachment === null) {
      return;
    }
    setShareBusy(true);
    setShareError(null);
    const result = await shareDocument(chat.chatId, shareText);
    if (!result.ok) {
      setShareBusy(false);
      setShareError(chatText.document.shareFailed);
      return;
    }
    setAttachment({ ...attachment, sharedText: shareText });
    setShareOpen(false);
    setShareBusy(false);
    await sendDraft();
  };

  const confirmRemoveDocument = async () => {
    setRemoveDocOpen(false);
    if (chat.chatId === null) {
      return;
    }
    const result = await removeDocument(chat.chatId);
    if (result.ok) {
      setAttachment(null);
      setDocNotice(null);
    } else {
      setDocNotice(chatText.document.removeFailed);
    }
  };

  const openChatList = () => {
    setView("list");
    void chatList.load();
  };

  const openChat = async (id: number) => {
    const opened = await chat.openChat(id);
    if (opened) {
      setView("conversation");
    }
  };

  const deleteChat = async (id: number) => {
    const code = await chatList.remove(id);
    if (code === null && id === chat.chatId) {
      chat.closeChat();
    }
    return code;
  };

  // Keep the newest messages in view while the user is at the bottom.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the chat values are the trigger; the work uses refs.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller && stickRef.current) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [chat.messages, chat.streamText, chat.phase]);

  // The document attached to the open chat, reloaded whenever the open
  // chat changes. A failed load simply shows no card.
  useEffect(() => {
    let current = true;
    setAttachment(null);
    setDocNotice(null);
    setShareOpen(false);
    const chatId = chat.chatId;
    if (chatId === null) {
      return;
    }
    void (async () => {
      const result = await getDocument(chatId);
      if (current && result.ok) {
        setAttachment(result.value);
      }
    })();
    return () => {
      current = false;
    };
  }, [chat.chatId]);

  // Arriving from Documents with a freshly created document chat: open
  // it and put the cursor in the composer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the request is the trigger; chat and the callback are read once per request.
  useEffect(() => {
    if (chatRequest === null || handledRequest.current === chatRequest.nonce) {
      return;
    }
    handledRequest.current = chatRequest.nonce;
    setView("conversation");
    void chat.openChat(chatRequest.id);
    onChatRequestHandled?.();
    textareaRef.current?.focus();
  }, [chatRequest]);

  const noteScrollPosition = () => {
    const scroller = scrollRef.current;
    if (scroller) {
      stickRef.current =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 96;
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div
        ref={scrollRef}
        onScroll={noteScrollPosition}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-6"
      >
        <ScreenHeader
          heading={text.chat.heading}
          description={text.chat.description}
        />
        {view === "conversation" ? (
          <>
            <section
              aria-labelledby="api-key-heading"
              className="flex flex-col gap-3 rounded-md border border-border p-4"
            >
              <h2
                id="api-key-heading"
                className="flex items-center gap-2 text-base font-semibold"
              >
                <KeyRound aria-hidden="true" className="size-5" />
                {apiKey.heading}
              </h2>
              {errorCode !== null && status === null ? (
                <ErrorNotice message={keyErrorMessage(errorCode)} />
              ) : status === null ? (
                <p className="text-sm text-muted-foreground">
                  {apiKey.checking}
                </p>
              ) : status.hasKey ? (
                <>
                  <p className="text-sm">
                    {status.storage === "session"
                      ? apiKey.sessionOnly
                      : apiKey.saved}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <AppButton
                      variant="outline"
                      className="border-input focus-visible:ring-ring!"
                      onClick={() => {
                        setKeyError(undefined);
                        setKeyDialogOpen(true);
                      }}
                      disabled={busy}
                    >
                      {apiKey.replace}
                    </AppButton>
                    <AppButton
                      variant="destructive"
                      // The stock colors have too little contrast in dark mode.
                      className="bg-destructive! text-background! focus-visible:ring-ring!"
                      onClick={() => setRemoveOpen(true)}
                      disabled={busy}
                    >
                      {apiKey.remove}
                    </AppButton>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm">{apiKey.notSet}</p>
                  <div>
                    <AppButton
                      onClick={() => {
                        setKeyError(undefined);
                        setKeyDialogOpen(true);
                      }}
                      disabled={busy}
                    >
                      {apiKey.add}
                    </AppButton>
                  </div>
                </>
              )}
            </section>
            <FreeModelsSection
              list={list}
              errorCode={modelsError}
              busy={modelsBusy}
              updateFailed={updateFailed}
              onRefresh={() => void refresh()}
              selectedId={selectedModel?.id ?? null}
              onSelect={(id) =>
                setSelectedModelId((previous) => (previous === id ? null : id))
              }
            />
            <section
              aria-labelledby="conversation-heading"
              className="flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="conversation-heading"
                  className="text-base font-semibold"
                >
                  {chatText.conversation}
                </h2>
                <div className="flex flex-wrap gap-2">
                  <AppButton
                    variant="outline"
                    className="border-input focus-visible:ring-ring!"
                    onClick={openChatList}
                    disabled={generating}
                  >
                    {chatText.allChats}
                  </AppButton>
                  <AppButton
                    variant="outline"
                    className="border-input focus-visible:ring-ring!"
                    onClick={chat.newChat}
                    disabled={
                      generating ||
                      (chat.chatId === null && chat.messages.length === 0)
                    }
                  >
                    {chatText.newChat}
                  </AppButton>
                </div>
              </div>
              {chat.loadError !== null && (
                <ErrorNotice message={chatText.loadFailed} />
              )}
              {chat.messages.length === 0 && !generating ? (
                <p className="text-sm text-muted-foreground">
                  {chatText.empty}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {chat.messages.map((message) => (
                    <li
                      key={message.id}
                      className={`max-w-[85%] whitespace-pre-wrap break-words rounded-md px-3 py-2 text-sm ${
                        message.role === "user"
                          ? "ml-auto bg-primary text-primary-foreground"
                          : "mr-auto bg-muted"
                      }`}
                    >
                      <span className="sr-only">
                        {message.role === "user"
                          ? `${chatText.you}: `
                          : `${chatText.assistant}: `}
                      </span>
                      <span>{message.content}</span>
                    </li>
                  ))}
                  {generating && chat.streamText === "" && (
                    <li className="mr-auto max-w-[85%] rounded-md bg-muted px-3 py-2 text-sm">
                      <span>{chatText.thinking}</span>
                    </li>
                  )}
                  {generating && chat.streamText !== "" && (
                    <li className="mr-auto max-w-[85%] whitespace-pre-wrap break-words rounded-md bg-muted px-3 py-2 text-sm">
                      <span className="sr-only">{`${chatText.assistant}: `}</span>
                      <span>{chat.streamText}</span>
                      <span
                        aria-hidden="true"
                        className="ml-1 inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-foreground/60 motion-reduce:animate-none"
                      />
                    </li>
                  )}
                </ul>
              )}
              {chat.sendError !== null && (
                <ErrorNotice message={chatErrorMessage(chat.sendError)} />
              )}
              {chat.streamError !== null && (
                <ErrorNotice message={chatErrorMessage(chat.streamError)} />
              )}
            </section>
          </>
        ) : (
          <ChatListView
            chats={chatList.chats}
            loadError={chatList.loadError}
            loading={chatList.loading}
            hasMore={chatList.hasMore}
            openChatId={chat.chatId}
            onBack={() => setView("conversation")}
            onRetry={() => void chatList.load()}
            onOpen={(id) => void openChat(id)}
            onShowMore={() => void chatList.showMore()}
            onRename={chatList.rename}
            onDelete={deleteChat}
          />
        )}
      </div>
      <p role="status" className="sr-only">
        {generating
          ? chat.streamText
            ? chatText.replying
            : chatText.thinking
          : ""}
      </p>
      {view === "conversation" && (
        <form
          className="border-t border-border p-4 md:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            void submitMessage();
          }}
        >
          {attachment !== null && (
            <div className="mb-3">
              <DocumentAttachmentCard
                attachment={attachment}
                disabled={generating}
                onRemove={() => setRemoveDocOpen(true)}
              />
            </div>
          )}
          {docNotice !== null && (
            <div className="mb-3">
              <ErrorNotice message={docNotice} />
            </div>
          )}
          <Label htmlFor="chat-message">{text.chat.inputLabel}</Label>
          <div className="mt-2 flex items-end gap-2">
            <Textarea
              ref={textareaRef}
              id="chat-message"
              className="max-h-32 min-h-11"
              placeholder={text.chat.inputPlaceholder}
              rows={1}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-describedby={hint ? "chat-send-hint" : undefined}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submitMessage();
                }
              }}
            />
            {generating ? (
              <AppButton
                type="button"
                variant="outline"
                className="border-input focus-visible:ring-ring!"
                onClick={chat.stop}
              >
                <Square aria-hidden="true" />
                {text.chat.stop}
              </AppButton>
            ) : (
              <AppButton
                type="submit"
                disabled={!canSend}
                aria-describedby={hint ? "chat-send-hint" : undefined}
              >
                <Send aria-hidden="true" />
                {text.chat.send}
              </AppButton>
            )}
          </div>
          {hint && (
            <p
              id="chat-send-hint"
              className="mt-2 text-sm text-muted-foreground"
            >
              {hint}
            </p>
          )}
        </form>
      )}
      {keyDialogOpen && (
        <InputDialog
          title={status?.hasKey ? apiKey.replaceTitle : apiKey.addTitle}
          description={apiKey.description}
          label={apiKey.inputLabel}
          placeholder={apiKey.placeholder}
          confirmLabel={apiKey.save}
          cancelLabel={apiKey.cancel}
          showLabel={apiKey.show}
          hideLabel={apiKey.hide}
          secret
          error={keyError}
          busy={busy}
          onConfirm={(value) => void submitKey(value)}
          onClose={() => setKeyDialogOpen(false)}
        />
      )}
      {removeOpen && (
        <ConfirmDialog
          title={apiKey.removeTitle}
          description={apiKey.removeDescription}
          confirmLabel={apiKey.remove}
          cancelLabel={apiKey.cancel}
          onConfirm={() => void confirmRemove()}
          onCancel={() => setRemoveOpen(false)}
        />
      )}
      {shareOpen && attachment !== null && (
        <ShareDocumentDialog
          name={attachment.name}
          fullText={attachment.text}
          sharedText={shareText}
          busy={shareBusy}
          error={shareError}
          onConfirm={() => void confirmShare()}
          onCancel={() => setShareOpen(false)}
        />
      )}
      {removeDocOpen && attachment !== null && (
        <ConfirmDialog
          title={chatText.document.removeTitle}
          description={chatText.document.removeDescription(attachment.name)}
          confirmLabel={chatText.document.remove}
          cancelLabel={chatText.cancel}
          onConfirm={() => void confirmRemoveDocument()}
          onCancel={() => setRemoveDocOpen(false)}
        />
      )}
    </div>
  );
}
