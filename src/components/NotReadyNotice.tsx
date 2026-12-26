import { Info } from "lucide-react";
import { text } from "@/text/en";

type NotReadyNoticeProps = {
  id: string;
  message: string;
};

/** Marks a screen whose feature is not built yet. Remove it with the feature. */
export function NotReadyNotice({ id, message }: NotReadyNoticeProps) {
  return (
    <div className="flex gap-3 rounded-md border border-input bg-muted p-3 text-sm">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p id={id}>
        <strong className="font-semibold">{text.notReady}.</strong> {message}
      </p>
    </div>
  );
}
