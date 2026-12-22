// Color themes of the web app. An admin picks one in the inbox (/admin/aussehen), it applies to everyone.
// The colors themselves are in apps/web/src/themes.css. Here is only what the server needs outside of the
// web app: mails, Discord, app icon, browser bar. themes.test.ts checks that both files say the same.
import { sql } from "./db";

export const THEMES = {
  apricot: { support: "#17386b", dark: "#12151d" },
  berry: { support: "#6a1b45", dark: "#161217" },
  butter: { support: "#0b4a63", dark: "#101618" },
  lilac: { support: "#0f4a3c", dark: "#14121a" },
} as const;
export type ThemeId = keyof typeof THEMES;
export const DEFAULT_THEME: ThemeId = "apricot";
export const isTheme = (v: unknown): v is ThemeId => typeof v === "string" && Object.hasOwn(THEMES, v);

// kept in memory: pages, mails and icons need it all the time. Read once at the start (main.ts).
let current: ThemeId = DEFAULT_THEME;

export const themeId = () => current;
export const theme = () => THEMES[current];

export async function loadTheme() {
  const [r] = (await sql`SELECT value FROM support.settings WHERE key = 'theme'`) as { value: unknown }[];
  current = isTheme(r?.value) ? r.value : DEFAULT_THEME;
}

export async function saveTheme(id: ThemeId) {
  await sql`INSERT INTO support.settings (key, value) VALUES ('theme', ${JSON.stringify(id)}::text::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  current = id;
}
