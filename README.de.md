<div align="center">

<img src="apps/web/public/themes/apricot/icon.svg" alt="Fairdesk-Logo" width="96" height="96">

# Fairdesk

**Selbst gehostete Hilfe-Seite und Ticket-System, das die Privatsphäre deiner Kunden achtet.**

Hilfe-Artikel · „Problem melden“ · Team-Postfach · verschlüsselt gespeichert · kein Tracking

[Funktionen](#-funktionen) · [Schnellstart](#-schnellstart) · [Einstellungen](#%EF%B8%8F-einstellungen) · [Entwicklung](#-entwicklung) · [English](./README.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="Fairdesk-Startseite: links die Suche, rechts die eigenen Anfragen" width="900">
</picture>

</div>

<br>

## Warum Fairdesk?

Die meisten Helpdesk-Tools sind Cloud-Dienste: Sie tracken Besucher, laden fremde Skripte und speichern die Nachrichten deiner Kunden auf fremden Servern.
Fairdesk ist das Gegenteil: **eine kleine App auf deinem eigenen Server**, die Daten verschlüsselt in deiner eigenen Datenbank.

| | Fairdesk |
|---|---|
| 🏠 **Betrieb** | Dein Server, ein `docker compose up` |
| 🔒 **Daten** | Verschlüsselt in deinem Postgres (AES-256-GCM) |
| 👀 **Tracking** | Keins. Keine Cookies für Besucher, keine fremden Skripte, Schriften oder CDNs |
| 👤 **Kundenkonto** | Nicht nötig. Kunden bekommen einen persönlichen Link per Mail |
| 💸 **Kosten** | Kostenlos und OpenSource (AGPL-3.0) |

## ✨ Funktionen

**Für deine Kunden**

- 📚 **Hilfe-Seite** mit Markdown-Artikeln auf Deutsch und Englisch, Inhaltsverzeichnis und Sprungmarken
- 🔍 **Suche**, die direkt zum passenden Abschnitt springt
- 📝 **Problem melden** ohne Konto, mit Anhängen (Bilder, PDF)
- 🔗 **Persönlicher Link** zur Anfrage: Antworten lesen, mit Anhang antworten, als erledigt markieren, oder einfach per Mail antworten
- 🔁 **Wer ist dran?** Steht an jeder Anfrage, für Kunden und Team mit denselben Worten
- 👍 **„Hat das geholfen?“** unter jedem Artikel, ohne IP und Cookie gespeichert
- 📱 **Installierbare Web-App (PWA)** vom 320-px-Handy bis zum PC, hell und dunkel
- 🎨 **Vier Farb-Themen**, hell und dunkel, mit einem Klick im Postfach
- 🌍 **Deutsch und Englisch** überall, auch im Team-Postfach

**Für dein Team**

- 📥 **Postfach** sortiert danach, wer dran ist, mit Suche, internen Notizen, Tastenkürzeln und Umschalter auf die Sicht der Kunden
- 👥 **Rollen im Team:** Admin, Agent, Lesen, einstellbar im Postfach
- 💬 **Textbausteine** mit Platzhalter `{name}`
- 🏷 **Anfrage-Kategorien** selbst einstellen im Postfach (Namen Deutsch + Englisch, Reihenfolge, ausblenden)
- ✉️ **Mail rein und raus:** Antworten per SMTP, Antworten auf `[#Nummer]` landen in der richtigen Anfrage
- ⏱️ **SLA:** Prioritäten, Fristen für erste Antwort und Lösung, auf Wunsch nur in der Arbeitszeit, Mail kurz vor und nach Ablauf
- ⏰ **Erinnerung** an offene Anfragen ohne Antwort
- 📊 **Artikel-Feedback** im Überblick
- 🎫 **Discord-Tickets** (optional): eingebauter Bot mit Knopf „Ticket öffnen“ und privaten Threads, Antworten aus dem Postfach
- 🚨 **Störungs-Banner** aus deiner [Uptime-Kuma](https://github.com/louislam/uptime-kuma)-Statusseite (optional)
- 🔑 **Anmeldung per Mail-Link**, keine Passwörter. Optional: Google, GitHub oder eigener OIDC-Anbieter

**Sicherheit eingebaut**

- Anfragen, Nachrichten und Anhänge **verschlüsselt gespeichert**, Details in [docs/ENCRYPTION.md](docs/ENCRYPTION.md)
- Antworten per Mail zählen nur mit **bestandenem DMARC**
- **Spam-Schutz ohne Captcha:** Zeit-Schein, Honigtopf, Grenzen je IP und Adresse, Link-Grenze
- Anhänge werden **am Inhalt geprüft**, nicht am Dateinamen, und in einer Sandbox ausgeliefert
- Strenge **Content Security Policy**, nur Startseite und Artikel sind für Suchmaschinen sichtbar

<div align="center">
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/inbox-dark.png">
  <img src="docs/inbox-light.png" alt="Team-Postfach von Fairdesk: Liste, Gespräch und Angaben" width="900">
</picture>

<br>

<table>
  <tr>
    <td><img src="docs/mobile-start.png" alt="Startseite auf dem Handy" width="240"></td>
    <td><img src="docs/mobile-report.png" alt="Problem melden auf dem Handy" width="240"></td>
    <td><img src="docs/mobile-request.png" alt="Eine Anfrage auf dem Handy" width="240"></td>
  </tr>
  <tr>
    <td align="center"><sub>Startseite</sub></td>
    <td align="center"><sub>Problem melden</sub></td>
    <td align="center"><sub>Deine Anfrage</sub></td>
  </tr>
</table>
</div>

## 🚀 Schnellstart

Du brauchst einen Server mit **Docker**, eine **Domain** und ein **SMTP-Konto** zum Mailversand.

```sh
git clone https://github.com/DrBroty/fairdesk.git
cd fairdesk
cp .env.example .env     # ausfüllen, jede Zeile ist erklärt
docker compose up -d
```

Fairdesk läuft jetzt auf `127.0.0.1:3300`. Davor kommt ein Reverse-Proxy mit HTTPS, zum Beispiel [Caddy](https://caddyserver.com):

```caddy
support.example.com {
	reverse_proxy 127.0.0.1:3300
}
```

`https://support.example.com/anmelden` öffnen, Admin-Adresse eingeben, Link in der Mail anklicken. Fertig.

> [!IMPORTANT]
> Sichere deine `.env`. Ohne `DATA_KEY` und `DATA_INDEX_KEY` lassen sich die Anfragen nicht mehr entschlüsseln, auch nicht aus einer Datenbank-Sicherung.

📖 Ausführliche Anleitung (Englisch): [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)

## ⚙️ Einstellungen

Alles steht in der `.env`. Die wichtigsten:

| Variable | Pflicht | Wofür |
|---|:---:|---|
| `PUBLIC_URL` | ✅ | Adresse deiner Hilfe-Seite |
| `PRODUCT_NAME` | ✅ | Name deines Produkts, in Titeln und Mails |
| `SUPPORT_ADMINS` | ✅ | Mail-Adressen deiner Admins. Weitere Personen im Postfach unter *Team* |
| `SUPPORT_EMAIL` | ✅ | Adresse, an die Kunden schreiben |
| `EMAIL_SMTP_URL` | ✅ | SMTP-Server für ausgehende Mails |
| `DATA_KEY`, `DATA_INDEX_KEY` | ✅ | Schlüssel für die Verschlüsselung |
| `IMPRINT_URL`, `PRIVACY_URL` | | Impressum und Datenschutz in der Fußzeile (leer = ausgeblendet) |
| `STATUS_URL`, `STATUS_SOURCE` | | Statusseite und Störungs-Banner |
| `APP_URL` | | Deine App, für `@app/…`-Links in Artikeln |
| `DISCORD_BOT_TOKEN`, `DISCORD_TICKET_CHANNEL` | | Discord-Tickets (leer = aus) |
| `GOOGLE_…`, `GITHUB_…`, `OIDC_…` | | Anmelde-Knöpfe für Google, GitHub, eigenen OIDC-Anbieter |

Alle Einstellungen mit Erklärung: [`.env.example`](.env.example).

**Eigener Look:** Wähle im Postfach unter *Aussehen* eins von vier Farb-Themen. Mails, Discord und das App-Icon ändern sich mit.

<img src="docs/themes.png" alt="Die vier Farb-Themen: Aprikose, Beere, Butter, Flieder" width="900">

Anfrage-Kategorien stehen im Postfach unter *Kategorien*, Artikel in `content/de` und `content/en`. Eigenes App-Icon: `icon.svg`, `icon.png`, `logo-192.png`, `apple-touch-icon.png`, `maskable-192.png` und `maskable-512.png` nach `apps/web/public/` legen, sie gehen vor. Eigene Farben: `apps/web/src/themes.css`.

## 🛠 Entwicklung

Gebaut mit [Bun](https://bun.sh), React 19, React Router 7, Tailwind CSS 4 und PostgreSQL.

```sh
bun install
bun run build        # baut die Web-App
bun test             # braucht PostgreSQL
bun run typecheck
```

## 📄 Lizenz

[GNU AGPL-3.0](LICENSE). Du darfst Fairdesk frei nutzen, ändern und weitergeben.
Wer eine **geänderte** Version für andere betreibt, muss ihnen den Quellcode anbieten. Dafür gibt es den Link „Quellcode“ in der Fußzeile, `SOURCE_URL` auf den eigenen Fork setzen.
