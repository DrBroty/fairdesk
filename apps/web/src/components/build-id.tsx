import { toast } from "sonner";
import { BUILD_ID } from "@/utils/build-id";
import { cn } from "@/utils/tw";

/** graue Build-Nummer, antippen = kopieren */
export function BuildId({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          .writeText(BUILD_ID)
          .then(() => toast.success(`Build ${BUILD_ID} kopiert`))
          .catch(() => toast.error("Kopieren ging nicht"))
      }
      title="Build-Nummer kopieren"
      className={cn("rounded px-1 font-mono text-xs text-muted-foreground hover:text-foreground", className)}
    >
      Build {BUILD_ID}
    </button>
  );
}
