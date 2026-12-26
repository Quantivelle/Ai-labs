import { useState } from "react";
import { MainNav } from "@/components/MainNav";
import { AdvancedScreen } from "@/features/advanced/AdvancedScreen";
import { ChatScreen } from "@/features/chat/ChatScreen";
import { DocumentsScreen } from "@/features/documents/DocumentsScreen";
import { NotesScreen } from "@/features/notes/NotesScreen";
import type { ScreenId } from "@/lib/screens";

export function App() {
  const [current, setCurrent] = useState<ScreenId>("chat");
  // A chat to open when the AI Chat screen becomes visible, e.g. one
  // just created from a document. The nonce makes each request unique.
  const [chatRequest, setChatRequest] = useState<{
    id: number;
    nonce: number;
  } | null>(null);

  return (
    <div className="flex h-dvh flex-col bg-background pt-[env(safe-area-inset-top)] text-foreground md:flex-row">
      <MainNav current={current} onSelect={setCurrent} />
      {/* Screens stay mounted so typed text survives switching between them. */}
      <main className="min-h-0 min-w-0 flex-1">
        <div className="h-full" hidden={current !== "chat"}>
          <ChatScreen
            chatRequest={chatRequest}
            onChatRequestHandled={() => setChatRequest(null)}
          />
        </div>
        <div className="h-full" hidden={current !== "notes"}>
          <NotesScreen onNeedsAttention={() => setCurrent("notes")} />
        </div>
        <div className="h-full" hidden={current !== "documents"}>
          <DocumentsScreen
            onAskAi={(chatId) => {
              setChatRequest({ id: chatId, nonce: Date.now() });
              setCurrent("chat");
            }}
          />
        </div>
        <div className="h-full" hidden={current !== "advanced"}>
          <AdvancedScreen />
        </div>
      </main>
    </div>
  );
}
