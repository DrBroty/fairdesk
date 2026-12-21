import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Shell } from "@/components/shell";
import { t } from "@/utils/i18n";

export default function NotFound() {
  useEffect(() => {
    document.title = `${t("Seite nicht gefunden", "Page not found")} · Support`;
  }, []);
  return (
    <Shell className="max-w-[78rem]">
      <div className="side-user p-8 sm:p-14">
        <h1 className="text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-7xl">{t("Diese Seite gibt es nicht", "This page doesn't exist")}</h1>
        <p className="mt-5 max-w-[50ch] text-lg text-user-muted">{t("Vielleicht ist die Adresse falsch getippt oder der Artikel heißt jetzt anders.", "Maybe the address has a typo, or the article has a new name.")}</p>
        <Link to="/" className="btn-tactile mt-8 inline-flex h-13 items-center rounded-md bg-support px-6 text-lg font-bold text-support-foreground">{t("Hilfe durchsuchen", "Search help")}</Link>
      </div>
    </Shell>
  );
}
