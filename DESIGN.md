# DESIGN.md – Fairdesk

Gilt für jede Änderung an der Oberfläche (`apps/web`). Idee: **zwei Seiten, ein Tisch.**

## 1. Die Idee

- **Drei Farben, drei Aufgaben:** Die **Person, die fragt**, hat eine helle Farbe und steht **immer links**. Der **Support** hat eine dunkle Farbe und steht **immer rechts**. Die **dritte Farbe** zeigt den einen wichtigsten Knopf.
- Welche Farben das sind, bestimmt das Thema (Abschnitt 3). Die Aufgaben bleiben in jedem Thema gleich: im Logo, auf der Startseite, in den Nachrichten und in „Wer ist dran?“.
- **Bei jeder Änderung fragen:** Was muss die Person sehen? Was muss der Support sehen (Admin, Agent, Lesen)? Wer etwas nicht darf, sieht den Stand als Text und keinen gesperrten Knopf.
- Beide Seiten sehen denselben Stand mit denselben Worten: „Du bist dran“, „Wir sind dran“, „Erledigt“. Keine anderen Status-Namen erfinden.
- Farbe trägt Bedeutung. Die drei Farben nie als Deko und nie vertauscht.
- **Form einer Seite:** große runde Ecken, die untere Ecke auf der eigenen Seite ist eckig, wie bei einer Sprechblase. `.side-user`, `.side-support` oder in Nachrichten `rounded-bl-[0.25rem]` / `rounded-br-[0.25rem]`.

## 2. Jede Seite hat ihr eigenes Bild

Gemeinsam sind Farben, Schrift, Knöpfe und Felder. Der Aufbau richtet sich nach dem Zweck der Seite.

| Seite | Aufbau |
|---|---|
| Start | Zwei große Felder: links fragen und suchen, rechts schreiben oder eigene Anfragen |
| Problem melden | Formular links, rechts live der Zettel, der beim Support ankommt |
| Meine Anfragen | Zwei Spalten: Du bist dran / Wir sind dran, darunter Erledigt |
| Anfrage | Gespräch mit „Wer ist dran?“ oben |
| Artikel | Ruhige Lesespalte mit Inhaltsverzeichnis |
| Konto | Ruhige Liste: links das Thema, rechts Stand und Knopf (`/konto`, Team `/admin/konto`) |
| Postfach | Arbeitsplatz: Leiste in der Support-Farbe, Liste, Gespräch, Angaben |

Neue Seite: zuerst den Zweck festlegen, dann den Aufbau. Keine Kartenraster als Vorlage, keine Verläufe, kein Glas, keine Deko.

## 3. Farben und Themen

Nur CSS-Variablen, keine festen Hex-Werte in Komponenten. Jede Seite muss in **allen Themen** hell und dunkel funktionieren.

| Thema | Person | Support | Haupt-Knopf |
|---|---|---|---|
| `apricot` (Standard) | Aprikose | Nachtblau | Gelb |
| `berry` | Himmelblau | Beere | Gelb |
| `butter` | Buttergelb | Petrolblau | Koralle |
| `lilac` | Flieder | Grün | Gelb |

| Token | Wofür |
|---|---|
| `--user`, `--user-soft`, `--user-strong` | Person: großes Feld, Nachricht, Rand und Markierung |
| `--desk`, `--desk-muted`, `--desk-line` | Support: großes Feld, Nebentext und Linien darauf |
| `--support`, `--support-soft` | Support: Links und gewählte Schalter, Nachricht |
| `--action` | Der Haupt-Knopf (`.btn-action`) |
| `--orange`, `--orange-soft` | Interne Notiz, Warnung (Farbton je Thema) |
| `--red` | Löschen, Fehler, „Dringend“ (in allen Themen gleich) |
| `--control-border` | Rand von Knöpfen und Feldern (`--border` ist nur für Trennlinien) |

Neues Thema: Block hell und dunkel in `src/themes.css`, Eintrag in `apps/server/src/themes.ts` und `pages/admin-look.tsx`, Icons in `public/themes/<id>/`. Der Test `themes.test.ts` prüft Vollständigkeit und Kontraste. Person und Support müssen sich stark in der Helligkeit unterscheiden, damit sie auch bei Farbenblindheit klar getrennt sind.

## 4. Schrift

- **Atkinson Hyperlegible Next**, liegt lokal in der App (OFL). Sie ist für gute Lesbarkeit gemacht, z. B. Null mit Strich.
- Überschriften groß und fett (800), eng gesetzt. Fließtext mindestens 16 px, Nachrichten 17 px, höchstens ca. 70 Zeichen breit.
- Keine Wörter in Großbuchstaben, keine Mini-Zeile über Überschriften.
- Nummern: `tabular-nums`.

## 5. Knöpfe und Felder

- **Jeder Knopf mit Text hat Fläche oder Rand.** Haupt-Knopf `btn-tactile btn-action`, sonst `btn-outline` oder `btn-secondary`, Löschen `btn-danger`.
- Pro Bereich ein Haupt-Knopf. Der Text sagt, was passiert („Senden und erledigen“).
- Felder: Klasse `.field`, immer mit sichtbarer Beschriftung. Platzhalter ist nur ein Beispiel.
- Ein Knopf bleibt nicht stumm gesperrt: Das Formular sagt, was noch fehlt, und springt dorthin.
- Geschriebenes geht nicht verloren: Entwürfe über `utils/drafts.ts`.
- Icons **lucide**, Meldungen **sonner**, Fragen über `ask()` (`components/confirm.tsx`).

## 6. Lesbarkeit und Geräte

- Text mindestens 4,5:1 Kontrast, Nebentext 5,5:1, Ränder von Knöpfen und Feldern 3:1. Text nie mit Deckkraft blasser machen.
- Zustand nie nur mit Farbe zeigen: immer mit Wort und Form.
- Alle Breiten ab 320 px, Tablet, PC. Antippflächen mindestens 44 px. iPhone-PWA: `env(safe-area-inset-*)`.
- Alles geht mit der Tastatur, der Fokus ist sichtbar. Bewegung nur als Antwort auf eine Aktion, `prefers-reduced-motion` beachten.
- Texte: Deutsch und Englisch mit `t("…", "…")`, kurz und in einfachen Worten.

## 7. Prüfen vor dem Merge

- `node e2e/bilder.cjs`: alle Seiten in 320, 390, Tablet und PC, hell und dunkel. Bilder ansehen. Mit `LANG_UI=en` auf Englisch, mit `THEME=berry` in einem anderen Thema.
- `node e2e/klicks.cjs`: klickt eine Anfrage von beiden Seiten durch.
- `bun test`, `bun run typecheck`, `bun run build`.
