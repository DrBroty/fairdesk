# CLAUDE.md – Fairdesk

Selbst gehostete Hilfe-Seite und Ticket-System, OpenSource (AGPL-3.0).
Der Code ist öffentlich gedacht: **nie** echte Domains, Server-IPs, Namen, Adressen oder Schlüssel einchecken. Beispiele immer mit `example.com`.

## Regeln

- Mit dem Nutzer Deutsch, kurz, klare Fakten, beantwortbare Fragen. Keine Textwände.
- README und `docs/` auf Englisch (international), `README.de.md` auf Deutsch. Commits und PRs auf Deutsch. **Code-Kommentare auf Englisch.**
- Alle App-Texte Deutsch + Englisch, auch das Team-Postfach: `t("Deutsch", "English")` (`utils/i18n.ts`). Fehlermeldungen der API: deutsch im Code, Englisch in `errors-en.ts` (Test prüft jede Meldung).
- Eigene Arbeit selbst prüfen: `bun test`, `bun run typecheck`, `bun run build`, Diff lesen, UI im Handy- (320/390) und PC-Format ansehen (`node e2e/bilder.cjs`), Klick-Test (`node e2e/klicks.cjs`).
- Nie direkt auf `main` pushen. Nichts öffentlich schalten ohne ausdrückliches Ja des Nutzers.
- Immer responsiv (ab 320 px), iPhone-PWA mitdenken (safe-area).
- **Design ist Pflicht:** vor jeder Änderung an der Oberfläche [DESIGN.md](./DESIGN.md) lesen. Kein KI-Look, jede Komponente mit Zweck.
- Kein fremder Dienst im Code (kein Captcha-Anbieter, kein CDN, kein Tracking). Alles Optionale per `.env` abschaltbar.
- Neue Einstellung = `config.ts` + `.env.example` + `docs/SELF-HOSTING.md`.

## Aufbau

| Ordner | Was |
|---|---|
| `apps/server` | Bun-Server: API, Anmeldung (nur Team), Anfragen, Mail-Eingang, liefert `apps/web/dist` aus |
| `apps/web` | PWA: React 19, React Router 7, Tailwind 4 |
| `content/de`, `content/en` | Hilfe-Artikel als Markdown (Beispiele) |
| `deploy/` | Optionaler Cloudflare-Worker für den Mail-Eingang |
| `docs/` | Selbst hosten, Verschlüsselung (Englisch) |

## Wie es zusammenhängt

- **Marke:** `PRODUCT_NAME` (Titel, Mails, Manifest), `/api/config` liefert Name und Links an die Web-App. Leere Links (`STATUS_URL`, `IMPRINT_URL`, `PRIVACY_URL`) werden nicht angezeigt. `SOURCE_URL` = Link „Quellcode“ (AGPL §13).
- **Kunden haben kein Konto.** Hilfe lesen, suchen, „Problem melden“, Anfrage über persönlichen Link `/anfrage#<token>` (nur Hash in der DB). Der Link wird auf dem Gerät gemerkt (`local-tickets.ts`).
- **Team-Anmeldung** (`auth.ts`): Adresse in `SUPPORT_ADMINS` → Link per Mail (15 Min., einmal) → Cookie `support_session` (30 Tage). Notzugang `SUPPORT_ADMIN_KEY`. Optional Google/GitHub/OIDC (`oauth.ts`, `/api/auth/oauth/<id>/start|callback`, PKCE + state-Cookie): nur geprüfte Mail-Adresse, dann gleiche Regel wie Mail-Link (`signInEmail`: Team oder Kunde mit Anfrage). Kein Microsoft (Mail ungeprüft).
- **Konto** (`pages/account.tsx`, `/konto`, Team `/admin/konto`, API `/api/konto`): Adresse, Rolle, Name im Team (`users.display_name`, verschlüsselt, Kunden sehen nur „Support“), Mails, Geräte abmelden, gemerkte Anfragen vergessen, Sprache.
- **Weiter nach der Anmeldung** (`utils/after-login.ts`): Seite merken, danach dorthin. Antwort-Mails verlinken `/anfragen/<id>`: kennt das Gerät den persönlichen Link, geht es ohne Anmeldung auf, sonst wird nach der Anmeldung gefragt. Google/GitHub/OIDC kommen über `/anmelden#angemeldet` zurück.
- **Sitzung weg oder Rolle geändert:** `api()` meldet 401/403 (`SESSION_CHANGED`), `auth.tsx` fragt dann neu nach. Regelmäßiges Nachladen zeigt keine Fehler-Meldungen und lässt den Inhalt stehen.
- **Rollen** (`team.ts`, Tabelle `support.team`, `/admin/team`): `admin`, `agent`, `viewer`. `SUPPORT_ADMINS` = immer Admin. Rechte nur in `allowed()`: neue Postfach-Route ist beim Schreiben automatisch nur für Admins, Lesen für alle im Team. Web: `user.team` (Postfach), `user.admin`, `user.role`.
- **SLA** (`sla.ts`, Rechnen in `worktime.ts`, `/admin/sla`, Tabelle `support.settings` Schlüssel `sla`): Priorität je Anfrage, Fristen für erste Antwort und Lösung. Fristen werden nie gespeichert, immer gerechnet. Uhr läuft nur bei „offen“: Status nur über `writeStatus` (`tickets.ts`) schreiben, sonst stimmen die Pausen nicht. Kunden sehen Priorität und Fristen nicht.
- **Wer ist dran?** (`components/turn.tsx`): Status `open` = „Wir sind dran“, `answered` = „Du bist dran“, `closed` = „Erledigt“. Auf beiden Seiten dieselben Worte. Der Kunde kann selbst erledigen (`/api/anfrage/erledigt`, `/api/meine/erledigt`) und Anhänge an Antworten hängen (max. 15 je Anfrage). `/api/anfrage/stand` liefert den Status zu den auf dem Gerät gemerkten Links.
- **Farb-Themen** (`themes.ts`, `/admin/aussehen`, Tabelle `support.settings` Schlüssel `theme`): 4 Themen, gelten für alle. Farben in `apps/web/src/themes.css`, der Server setzt `data-theme` ins HTML und nimmt die Support-Farbe für Mails, Discord und Manifest. Icons in `public/themes/<id>/`, eine gleichnamige Datei direkt in `public/` geht vor.
- **Oberfläche:** `components/shell.tsx` = öffentliche Seiten, `components/desk.tsx` = Team-Bereich. Entwürfe liegen nur im Tab (`utils/drafts.ts`, sessionStorage).
- **Verschlüsselung** (`datacrypt.ts`, [docs/ENCRYPTION.md](docs/ENCRYPTION.md)): Zugriff nur über `toTicket`/`messagesOf`/`files.ts`, nie rohe Spalten lesen. Neue sensible Spalte = verschlüsseln + `enc_v` + Test. Adress-Suche nur über `email_idx`.
- **Daten:** Postgres, Schema `support`, Tabellen in `apps/server/src/db.ts`, **nur hinzufügen**.
- **Mail-Eingang:** `POST /api/intern/mail` (Schlüssel `INTERN_SECRET`), z. B. über `deploy/email-worker.js`. Antwort zählt nur mit `dmarc=pass` und passendem `headerFrom` (`senderVerified`).
- **Mail-Ausgang** (`mail.ts`): nodemailer über `EMAIL_SMTP_URL`. Im Test `MAIL_OUTBOX_URL`.
- **Discord** (`discord/bot.ts`, optional mit `DISCORD_BOT_TOKEN`): eingebauter Bot über das Gateway (`discord/gateway.ts`), auch Knöpfe/Formulare kommen darüber (keine Interactions-URL). Knopf „Ticket öffnen“ in `DISCORD_TICKET_CHANNEL` → privater Thread, Anfrage mit `source = discord`, Spalte `discord_thread`, ohne Mail-Adresse. Antworten/Schließen aus dem Postfach → `toDiscord()`. Team = `DISCORD_TEAM_ROLE`. Agenten-Namen gehen nicht nach Discord.
- **Kategorien** (`categories.ts`, Tabelle `support.categories`, `/admin/kategorien`): Kennung + Name DE/EN, Reihenfolge, ausblenden statt löschen. `anderes` gibt es immer (Rückfall). Max. 25 sichtbar (Discord-Auswahl). Web: `utils/categories.ts`.
- **Anhänge, Spam-Schutz, Störungs-Banner, Erinnerung, Suchmaschinen:** `files.ts`, `spam.ts`, `status.ts`, `reminders.ts`, `static.ts`.

## Befehle

```sh
bun install
bun test             # Tests (brauchen Postgres)
bun run typecheck    # muss 0 Fehler haben
bun run build        # baut apps/web/dist
node e2e/bilder.cjs  # Bilder nach e2e/bilder/ (frischen Server vorher auf Port 3390 starten, LANG_UI=en = Englisch, THEME=berry = anderes Thema)
node e2e/klicks.cjs  # klickt eine Anfrage von beiden Seiten durch (gleicher Server, frische Datenbank)
```

Tests brauchen Postgres (`TEST_DATABASE_URL`, Standard `postgres://support:support@localhost:5432/supporttest`).
In der Claude-Umgebung: `pg_ctlcluster 16 main start`, dann Nutzer `support`/`support` + Datenbank `supporttest` anlegen.

Server lokal für Bilder:

```sh
cd apps/server && PORT=3390 PUBLIC_URL=http://localhost:3390 NODE_ENV=test SUPPORT_IP_LIMIT=1000 SUPPORT_ADMINS=du@example.test \
  SUPPORT_ADMIN_KEY=$(printf 'k%.0s' $(seq 40)) DATA_KEY=$(openssl rand -base64 32) DATA_INDEX_KEY=$(openssl rand -base64 32) bun src/main.ts
```

## Fallen

- `/manifest.webmanifest` und Icons stehen NICHT direkt in `src/index.html` (Bun würde sie als Import auflösen). `build.ts` setzt sie beim Platzhalter `PUBLIC_HEAD` ein. Den Namen im Manifest setzt `static.ts`.
- `publicPath: "/"` im Build nötig, sonst laden Unterseiten wie `/artikel/<name>` die Dateien falsch.
- Artikel-Überschriften brauchen `{#marke}`. Links zur eigenen App als `@app/pfad` (ohne `APP_URL` fallen sie weg). Rohes HTML in Markdown wird nicht durchgelassen.
- Neuer Artikel: Datei in `content/de` UND `content/en` (Test prüft beide und alle internen Links).
