import { FileText, Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { LANG, t } from "@/utils/i18n";

// Attachments for "Report a problem" and for replies. Same limits as the server (files.ts).
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf";
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;

function sizeLabel(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace(".", LANG === "de" ? "," : ".")} MB`;
}

/** File → base64 (without "data:…;base64,") */
function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error(t("Datei konnte nicht gelesen werden.", "Could not read the file.")));
    r.readAsDataURL(file);
  });
}

export const encodeFiles = (files: File[]) => Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));

export function Attachments({ files, setFiles, compact }: { files: File[]; setFiles: (f: File[]) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!ACCEPT.split(",").includes(f.type)) {
        toast.error(t(`${f.name}: nur Bilder (PNG, JPG, WebP, GIF) und PDF.`, `${f.name}: only images (PNG, JPG, WebP, GIF) and PDF.`));
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        toast.error(t(`${f.name} ist zu groß (höchstens 5 MB).`, `${f.name} is too large (max. 5 MB).`));
        continue;
      }
      if (next.length >= MAX_FILES) {
        toast.error(t("Höchstens 3 Anhänge.", "At most 3 attachments."));
        break;
      }
      if (next.reduce((a, x) => a + x.size, 0) + f.size > MAX_TOTAL_BYTES) {
        toast.error(t("Anhänge zusammen höchstens 10 MB.", "Attachments together max. 10 MB."));
        break;
      }
      next.push(f);
    }
    setFiles(next);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="min-w-0">
      {files.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-md bg-secondary py-1.5 pl-3 pr-1.5">
              <FileText className="size-4.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{sizeLabel(f.size)}</span>
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={t(`${f.name} entfernen`, `Remove ${f.name}`)} className="btn-outline grid size-9 shrink-0 place-items-center rounded-md">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length < MAX_FILES && (
        <button type="button" onClick={() => input.current?.click()} className="btn-outline inline-flex min-h-11 items-center gap-2 rounded-md px-4 py-1.5 text-left font-semibold">
          <Paperclip className="size-4.5 shrink-0" /> {compact ? t("Bild oder PDF", "Image or PDF") : t("Bildschirmfoto oder PDF anhängen", "Attach screenshot or PDF")}
        </button>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => add(e.target.files)} />
      {!compact && <p className="mt-2 text-[15px] text-muted-foreground">{t("Bis zu 3 Dateien, je höchstens 5 MB.", "Up to 3 files, max. 5 MB each.")}</p>}
    </div>
  );
}
