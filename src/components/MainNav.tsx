import {
  FileText,
  FlaskConical,
  MessageSquare,
  NotebookPen,
} from "lucide-react";
import type { ScreenId } from "@/lib/screens";
import { cn } from "@/lib/utils";
import { text } from "@/text/en";

const items = [
  { id: "chat", label: text.chat.name, Icon: MessageSquare },
  { id: "notes", label: text.notes.name, Icon: NotebookPen },
  { id: "documents", label: text.documents.name, Icon: FileText },
  { id: "advanced", label: text.advanced.name, Icon: FlaskConical },
] as const;

type MainNavProps = {
  current: ScreenId;
  onSelect: (screen: ScreenId) => void;
};

/** Bottom bar on phones, sidebar from the `md` breakpoint. */
export function MainNav({ current, onSelect }: MainNavProps) {
  return (
    <nav
      aria-label={text.navLabel}
      className="order-last border-t border-border pb-[env(safe-area-inset-bottom)] md:order-first md:w-56 md:shrink-0 md:border-t-0 md:border-r md:p-3"
    >
      <p className="hidden px-3 py-2 text-lg font-semibold md:block">
        {text.appName}
      </p>
      <ul className="flex md:flex-col md:gap-1">
        {items.map(({ id, label, Icon }) => (
          <li key={id} className="flex-1">
            <button
              type="button"
              aria-current={current === id ? "page" : undefined}
              onClick={() => onSelect(id)}
              className={cn(
                "flex min-h-14 w-full flex-col items-center justify-center gap-1 border-t-2 border-transparent px-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-md md:border-t-0 md:border-l-4 md:px-3 md:text-sm",
                current === id &&
                  "border-primary bg-accent font-semibold text-primary",
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
