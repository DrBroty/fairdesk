import { toast } from "sonner";
import { BUILD_ID } from "@/utils/build-id";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

/** grey build number, tap to copy */
export function BuildId({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          .writeText(BUILD_ID)
          .then(() => toast.success(t(`Build ${BUILD_ID} kopiert`, `Build ${BUILD_ID} copied`)))
          .catch(() => toast.error(t("Kopieren ging nicht", "Could not copy")))
      }
      title={t("Build-Nummer kopieren", "Copy build number")}
      className={cn("rounded px-1 text-sm text-muted-foreground hover:text-foreground", className)}
    >
      Build {BUILD_ID}
    </button>
  );
}
