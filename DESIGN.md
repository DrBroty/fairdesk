# DESIGN.md – Fairdesk

Verbindlich für jede Änderung an der Oberfläche (`apps/web`).

## 1. Haltung

- Kein KI-Look: keine Kartenraster als Vorlage, keine unnötigen Verläufe, kein Glas, keine Deko, keine beliebigen Icons oder Animationen.
- **Keine Pillen und keine stark gerundeten Formen.** Knöpfe `rounded-md`, Karten höchstens `rounded-xl`.
- Jede Komponente hat einen Zweck. Zuerst Hierarchie, Schrift und Abstände, dann Farbe.
- Bestehende Komponenten nicht umbauen, ohne sie verstanden zu haben.
- Schrift **Inter** (lokal, kein Google Fonts), Icons **lucide**, Meldungen **sonner**. Immer hell und dunkel (`prefers-color-scheme`).

## 2. Farben

Nur CSS-Variablen aus `src/colors.css`, nie feste Hex-Werte in Komponenten.

| Token | Hell | Dunkel | Wofür |
|---|---|---|---|
| `--background` | `#f5f7f6` | `#0f1514` | Seite |
| `--primary` | `#10201e` | `#e8f0ee` | Text |
| `--secondary` | `#e8eeec` | `#172120` | Flächen |
| `--border` | `#dde5e3` | `#2a3836` | Trennlinien (nicht für Knopf-Ränder) |
| `--control-border` | `#c3d0cd` | `#3b4c49` | Rand von Knöpfen und Feldern |
| `--muted-foreground` | `#5a6b68` | `#9bb0ab` | Nebentext |
| `--blue` (= Petrol) | `#0f766e` | `#2dd4bf` | Akzent, Haupt-Knopf, Links |
| `--blue-foreground` | `#ffffff` | `#042f2e` | Schrift auf Petrol |
| `--red` | `#c62828` | `#ff7b7b` | Löschen, Fehler |


## 3. Lesbarkeit und Knöpfe

- Text mindestens 4,5:1 Kontrast, Nebentext 5,5:1. Nie Text mit Deckkraft blasser machen.
- Schrift auf Petrol: `--blue-foreground`, auf Rot: `--red-foreground`. Nie fest `white`.
- **Jeder Knopf mit Text hat Fläche oder Rand** (am Handy gibt es kein Darüberfahren). Haupt-Knopf `btn-tactile bg-blue`, Zweit-Knopf `btn-secondary` oder `btn-outline`.
- Felder: Rand `--control-border`, Fokus `--blue`, Platzhalter konkret und in voller Nebentext-Farbe.
- Zahlen, die untereinander stehen: `tabular-nums`. Fließtext höchstens ca. 75 Zeichen breit. Überschriften `text-balance`.

## 4. Responsiv

- Alle Breiten ab 320 px, Tablet, PC. Antippflächen mindestens 44 px. iPhone-PWA: `env(safe-area-inset-*)` beachten.
- Texte: Deutsch und Englisch mit `t("…", "…")`. Das Postfach ist nur Deutsch.

## 5. Prüfen vor dem Merge (jede UI-Änderung)

`node e2e/bilder.cjs` (320, 390, PC, hell und dunkel) ansehen: Kopf, Start, Melden, Artikel, Login, Postfach. Dazu `bun test`, `bun run typecheck`, `bun run build`.
