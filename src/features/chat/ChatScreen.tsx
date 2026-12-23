import { Send } from "lucide-react";
import { AppButton } from "@/components/AppButton";
import { NotReadyNotice } from "@/components/NotReadyNotice";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { text } from "@/text/en";

export function ChatScreen() {
  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-6">
        <ScreenHeader
          heading={text.chat.heading}
          description={text.chat.description}
        />
        <NotReadyNotice id="chat-not-ready" message={text.chat.notReady} />
        <p className="m-auto py-6 text-sm text-muted-foreground">
          {text.chat.empty}
        </p>
      </div>
      <form
        className="border-t border-border p-4 md:px-6"
        onSubmit={(event) => event.preventDefault()}
      >
        <Label htmlFor="chat-message">{text.chat.inputLabel}</Label>
        <div className="mt-2 flex items-end gap-2">
          <Textarea
            id="chat-message"
            className="max-h-32 min-h-11"
            placeholder={text.chat.inputPlaceholder}
            rows={1}
          />
          <AppButton type="submit" disabled aria-describedby="chat-not-ready">
            <Send aria-hidden="true" />
            {text.chat.send}
          </AppButton>
        </div>
      </form>
    </div>
  );
}
