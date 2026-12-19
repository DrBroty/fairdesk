import { Link } from "react-router-dom";
import { Shell } from "@/components/shell";
import { t } from "@/utils/i18n";

export default function NotFound() {
  return (
    <Shell>
      <div className="py-16 text-center">
        <p className="text-5xl font-bold text-muted-foreground">404</p>
        <p className="mt-3 text-lg font-semibold">{t("Diese Seite gibt es nicht.", "This page doesn't exist.")}</p>
        <Link to="/" className="mt-5 inline-block btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">{t("Zur Hilfe", "To the help")}</Link>
      </div>
    </Shell>
  );
}
