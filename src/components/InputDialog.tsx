import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { AppButton } from "@/components/AppButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type InputDialogProps = {
  title: string;
  description: string;
  label: string;
  placeholder?: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Labels for the show/hide button; only read when `secret`. */
  showLabel?: string;
  hideLabel?: string;
  /** Text the field starts with. Empty by default. */
  initialValue?: string;
  /** Masks the input, with a show/hide button. For keys and passwords. */
  secret?: boolean;
  error?: string;
  busy?: boolean;
  onConfirm: (value: string) => void;
  onClose: () => void;
};

/**
 * A one-field dialog for settings like an API key. Render it only while it
 * is open, so each opening starts from `initialValue` (empty by default).
 * While `busy`, it cannot be closed.
 */
export function InputDialog({
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  cancelLabel,
  showLabel,
  hideLabel,
  secret = false,
  error,
  busy = false,
  initialValue = "",
  onConfirm,
  onClose,
}: InputDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [visible, setVisible] = useState(false);
  const inputId = useId();
  const errorId = useId();

  const requestClose = () => {
    if (!busy) {
      onClose();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) {
      onConfirm(value);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          requestClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="border-border"
        onEscapeKeyDown={(event) => busy && event.preventDefault()}
        onInteractOutside={(event) => busy && event.preventDefault()}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>{label}</Label>
            <div className="relative">
              <Input
                id={inputId}
                type={secret && !visible ? "password" : "text"}
                className={secret ? "min-h-11 pr-14" : "min-h-11"}
                placeholder={placeholder}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
              />
              {secret && (
                <button
                  type="button"
                  onClick={() => setVisible(!visible)}
                  aria-label={visible ? hideLabel : showLabel}
                  aria-pressed={visible}
                  className="absolute inset-y-0 right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-md text-muted-foreground focus-visible:ring-ring focus-visible:outline-none"
                >
                  {visible ? (
                    <EyeOff aria-hidden="true" className="size-5" />
                  ) : (
                    <Eye aria-hidden="true" className="size-5" />
                  )}
                </button>
              )}
            </div>
            {error && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <AppButton
              type="button"
              variant="outline"
              className="border-input focus-visible:ring-ring!"
              onClick={requestClose}
              disabled={busy}
            >
              {cancelLabel}
            </AppButton>
            <AppButton type="submit" disabled={busy || value.trim() === ""}>
              {confirmLabel}
            </AppButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
