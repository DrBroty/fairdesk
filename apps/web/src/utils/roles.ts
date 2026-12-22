import { t } from "./i18n";

// Roles on the team in words. What a role may do is decided by the server (team.ts).
export type Role = "admin" | "agent" | "viewer";

export const ROLES: { id: Role; name: () => string; can: () => string }[] = [
  { id: "admin", name: () => t("Admin", "Admin"), can: () => t("darf alles, auch Team, Kategorien, Textbausteine und Löschen", "can do everything, including team, categories, canned replies and deleting") },
  { id: "agent", name: () => t("Agent", "Agent"), can: () => t("beantwortet Anfragen, ändert Status, Priorität und Thema", "answers requests, changes status, priority and topic") },
  { id: "viewer", name: () => t("Lesen", "Read only"), can: () => t("darf nur ansehen", "can only look") },
];
