import { Check } from "lucide-react";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

// "Whose turn is it?" is the core idea of Fairdesk: both sides always see who has to act next.
// Left (lilac) = the person asking, right (green) = support. Same order in the logo, the messages and here.

export type Status = "open" | "answered" | "closed";

const label = (status: Status, team?: boolean) => {
  if (status === "closed") return t("Erledigt", "Done");
  if (team) return status === "open" ? t("Ihr seid dran", "Your turn") : t("Wartet auf Antwort", "Waiting for reply");
  return status === "open" ? t("Wir sind dran", "Our turn") : t("Du bist dran", "Your turn");
};

/** Small mark for lists: two halves, the side whose turn it is is filled */
export function TurnMark({ status, team, onDesk, className }: { status: Status; team?: boolean; onDesk?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2 text-sm font-semibold", className)}>
      {status === "closed" ? (
        <Check className="size-4" strokeWidth={3} aria-hidden />
      ) : (
        <span className="flex gap-0.5" aria-hidden>
          <span className={cn("h-3.5 w-3 rounded-l-full border", status === "answered" ? "border-user-strong bg-user-strong" : onDesk ? "border-desk-muted" : "border-control-border")} />
          <span className={cn("h-3.5 w-3 rounded-r-full border", status === "open" ? (onDesk ? "border-desk-foreground bg-desk-foreground" : "border-support bg-support") : onDesk ? "border-desk-muted" : "border-control-border")} />
        </span>
      )}
      {label(status, team)}
    </span>
  );
}

/** Large strip above a request. The active side is filled and says what happens next, the other one says who waits. */
export function TurnBar({ status, person, team }: { status: Status; person: string; team?: boolean }) {
  const closed = status === "closed";
  const sides = [
    {
      id: "user",
      on: status === "answered",
      title: team ? t(`${person} ist dran`, `${person}'s turn`) : t("Du bist dran", "Your turn"),
      off: team ? person : t("Du", "You"),
      text: team ? t("Eure Antwort ist raus. Jetzt heißt es warten.", "Your answer is out. Now you wait.") : t("Unsere Antwort ist da. Schreib zurück oder markiere die Anfrage als erledigt.", "Our answer is here. Write back or mark the request as solved."),
      active: "rounded-bl-[0.25rem] bg-user text-user-foreground",
    },
    {
      id: "support",
      on: status === "open",
      title: team ? t("Ihr seid dran", "Your turn") : t("Wir sind dran", "Our turn"),
      off: "Support",
      text: team ? t(`${person} wartet auf eine Antwort.`, `${person} is waiting for an answer.`) : t("Du musst nichts tun. Die Antwort kommt per Mail und steht dann auch hier.", "Nothing to do for you. The answer comes by email and shows up here too."),
      active: "rounded-br-[0.25rem] bg-desk text-desk-foreground",
    },
  ];
  if (closed)
    return (
      <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-secondary px-5 py-4 text-lg font-bold">
        <Check className="size-5" strokeWidth={3} aria-hidden /> {t("Erledigt", "Done")}
        <span className="text-base font-normal text-muted-foreground">{team ? t("Schreibt die Person noch einmal, geht die Anfrage wieder auf.", "If the person writes again, the request reopens.") : t("Doch noch etwas? Schreib einfach, dann geht sie wieder auf.", "Something else? Just write and it reopens.")}</span>
      </p>
    );
  return (
    <div role="status" className="flex gap-1.5">
      {sides.map((s) =>
        s.on ? (
          <div key={s.id} className={cn("min-w-0 flex-1 rounded-2xl px-5 py-4", s.active)}>
            <p className="text-xl font-extrabold tracking-tight">{s.title}</p>
            <p className="mt-0.5 text-[15px]">{s.text}</p>
          </div>
        ) : (
          <div key={s.id} className={cn("flex max-w-[34%] shrink-0 items-center rounded-2xl border border-border px-3 text-sm sm:text-[15px] font-semibold text-muted-foreground sm:min-w-32 sm:justify-center", s.id === "user" ? "rounded-bl-[0.25rem]" : "rounded-br-[0.25rem]")}>
            <span className="truncate">{s.off}</span>
          </div>
        ),
      )}
    </div>
  );
}
