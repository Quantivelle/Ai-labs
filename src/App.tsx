import { useState } from "react";
import { MainNav } from "@/components/MainNav";
import { ChatScreen } from "@/features/chat/ChatScreen";
import { DocumentsScreen } from "@/features/documents/DocumentsScreen";
import { NotesScreen } from "@/features/notes/NotesScreen";
import type { ScreenId } from "@/lib/screens";

export function App() {
  const [current, setCurrent] = useState<ScreenId>("chat");

  return (
    <div className="flex h-dvh flex-col bg-background pt-[env(safe-area-inset-top)] text-foreground md:flex-row">
      <MainNav current={current} onSelect={setCurrent} />
      {/* Screens stay mounted so typed text survives switching between them. */}
      <main className="min-h-0 min-w-0 flex-1">
        <div className="h-full" hidden={current !== "chat"}>
          <ChatScreen />
        </div>
        <div className="h-full" hidden={current !== "notes"}>
          <NotesScreen onNeedsAttention={() => setCurrent("notes")} />
        </div>
        <div className="h-full" hidden={current !== "documents"}>
          <DocumentsScreen />
        </div>
      </main>
    </div>
  );
}
