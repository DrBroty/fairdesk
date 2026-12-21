import { AlertTriangle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/utils/i18n";
import { HoldButton } from "./knopf-effekte";

// Our own confirmation dialog instead of the browser's confirm() (looks the same everywhere, DESIGN.md).
// Phone: from the bottom (drawer), from sm up: centred. Esc or a click outside = cancel.

export interface AskOptions {
  title: string;
  text?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** red: deleting and anything else that cannot be undone */
  danger?: boolean;
}

type Offen = AskOptions & { resolve: (ok: boolean) => void };
let zeigen: ((o: Offen) => void) | null = null;

/** Ask a question. true = confirmed. Without ConfirmHost (e.g. tests): browser confirm. */
export function ask(o: AskOptions): Promise<boolean> {
  if (!zeigen) return Promise.resolve(window.confirm([o.title, o.text].filter(Boolean).join("\n\n")));
  return new Promise((resolve) => zeigen!({ ...o, resolve }));
}

/** once in main.tsx */
export function ConfirmHost() {
  const [offen, setOffen] = useState<Offen | null>(null);
  const abbrechen = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    zeigen = (o) => setOffen((alt) => (alt?.resolve(false), o));
    return () => {
      zeigen = null;
    };
  }, []);

  function fertig(antwort: boolean) {
    offen?.resolve(antwort);
    setOffen(null);
  }

  useEffect(() => {
    if (!offen) return;
    const vorher = document.activeElement as HTMLElement | null;
    // for dangerous actions the focus is on Cancel (Enter does not delete by accident)
    (offen.danger ? abbrechen : ok).current?.focus();
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        fertig(false);
      }
      // Tab stays inside the dialog
      if (e.key === "Tab") {
        const a = abbrechen.current, b = ok.current;
        if (!a || !b) return;
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), b.focus());
        else if (!e.shiftKey && document.activeElement === b) (e.preventDefault(), a.focus());
      }
    };
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("keydown", taste);
      vorher?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen]);

  if (!offen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="presentation">
      <div className="absolute inset-0 bg-black/50" onClick={() => fertig(false)} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ask-titel"
        aria-describedby={offen.text ? "ask-text" : undefined}
        className="relative w-full rounded-t-3xl border border-border bg-background px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:pb-5"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-md bg-fill sm:hidden" aria-hidden />
        <div className="flex items-start gap-3">
          {offen.danger && (
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-red/10 text-red">
              <AlertTriangle className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <h2 id="ask-titel" className="text-lg font-bold leading-snug">{offen.title}</h2>
            {offen.text && <p id="ask-text" className="mt-1 text-[15px] text-muted-foreground">{offen.text}</p>}
          </div>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={abbrechen} type="button" onClick={() => fertig(false)} className="btn-secondary rounded-md px-4 py-2.5 font-semibold">
            {offen.cancelLabel ?? t("Abbrechen", "Cancel")}
          </button>
          {offen.danger ? (
            // dangerous = press and hold (knopf-effekte.tsx)
            <HoldButton
              ref={ok}
              onConfirm={() => fertig(true)}
              hint={t("Gedrückt halten zum Bestätigen", "Press and hold to confirm")}
              aria-describedby="ask-halten"
              className="rounded-md bg-red px-4 py-2.5 font-semibold text-red-foreground"
            >
              {offen.confirmLabel}
            </HoldButton>
          ) : (
            <button ref={ok} type="button" onClick={() => fertig(true)} className="btn-tactile rounded-md bg-blue px-4 py-2.5 font-semibold text-blue-foreground">
              {offen.confirmLabel}
            </button>
          )}
        </div>
        {offen.danger && (
          <p id="ask-halten" className="mt-2 text-center text-sm text-muted-foreground sm:text-right">
            {t("Knopf gedrückt halten zum Bestätigen.", "Press and hold the button to confirm.")}
          </p>
        )}
      </div>
    </div>
  );
}
