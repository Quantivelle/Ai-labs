import { FileText } from "lucide-react";
import { AppButton } from "@/components/AppButton";
import type { DocumentAttachment } from "@/lib/commands/chats";
import { text } from "@/text/en";

type DocumentAttachmentCardProps = {
  attachment: DocumentAttachment;
  disabled: boolean;
  onRemove: () => void;
};

/**
 * The document attached to the open chat, shown above the composer.
 * Until the user consents, none of its text goes anywhere; after that,
 * the consented prefix rides along with each message.
 */
export function DocumentAttachmentCard({
  attachment,
  disabled,
  onRemove,
}: DocumentAttachmentCardProps) {
  const shared = text.chat.document;
  return (
    <section
      aria-label={shared.attached(attachment.name)}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border p-3"
    >
      <FileText aria-hidden="true" className="size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{attachment.name}</p>
        <p className="text-sm text-muted-foreground">
          <span>{shared.characters(attachment.text.length)}</span>
          {" · "}
          <span>
            {attachment.sharedText === null ? shared.notSentYet : shared.shared}
          </span>
        </p>
      </div>
      <AppButton
        type="button"
        variant="outline"
        className="border-input focus-visible:ring-ring!"
        disabled={disabled}
        onClick={onRemove}
      >
        {shared.remove}
      </AppButton>
    </section>
  );
}
