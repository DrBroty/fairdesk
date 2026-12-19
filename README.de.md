# Fairdesk

**Selbst gehostete Hilfe-Seite und Ticket-System mit Datenschutz.**
Hilfe-Artikel, „Problem melden“ und ein Postfach für dein Team. Kein Tracking, keine fremden Skripte, Daten verschlüsselt gespeichert.

[English](./README.md)

![Fairdesk Startseite](docs/screenshot.png)

## Was es kann

- **Hilfe:** Artikel in Markdown (Deutsch + Englisch), Suche mit Sprung zum passenden Abschnitt, „Hat das geholfen?“ ohne Cookies.
- **Problem melden:** Kunden brauchen kein Konto. Anhänge (Bilder, PDF, am Inhalt geprüft). Spam-Schutz ohne Captcha.
- **Persönlicher Link:** Kunden bekommen einen Link per Mail und lesen und antworten dort oder per Mail.
- **Postfach fürs Team:** Antworten, interne Notizen, Status, Textbausteine, Erinnerung an offene Anfragen. Anmeldung per Mail-Link, ohne Passwort.
- **Mail rein und raus:** Antworten per SMTP. Antworten auf `[#Nummer]` landen in der richtigen Anfrage, nur mit bestandenem DMARC.
- **Verschlüsselt:** Anfragen, Nachrichten und Anhänge liegen verschlüsselt in der Datenbank (AES-256-GCM).
- **Störungs-Banner** aus deiner Uptime-Kuma-Statusseite (optional).
- **PWA:** Handy ab 320 px, Tablet, PC, hell und dunkel.

## Schnellstart (Docker)

```sh
git clone https://github.com/DrBroty/fairdesk.git && cd fairdesk
cp .env.example .env      # ausfüllen, siehe Kommentare
docker compose up -d
```

Davor einen Reverse-Proxy mit HTTPS auf `127.0.0.1:3300` setzen.
Anleitung (Englisch): [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## Lizenz

[AGPL-3.0](./LICENSE). Wer eine geänderte Version für andere betreibt, muss ihnen den Quellcode anbieten (Link „Quellcode“ in der Fußzeile, `SOURCE_URL`).
