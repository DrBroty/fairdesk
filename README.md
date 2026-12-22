<div align="center">

<img src="apps/web/public/themes/apricot/icon.svg" alt="Fairdesk logo" width="96" height="96">

# Fairdesk

**Self-hosted help center and ticket system that respects your customers' privacy.**

Help articles · "Report a problem" · team inbox · encrypted at rest · no tracking

[Features](#-features) · [Quick start](#-quick-start) · [Configuration](#%EF%B8%8F-configuration) · [Development](#-development) · [Deutsch](./README.de.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="Fairdesk start page: search on the left, your own requests on the right" width="900">
</picture>

</div>

<br>

## Why Fairdesk?

Most help desk tools are SaaS products that track visitors, load third-party scripts and keep your customers' messages on someone else's servers.
Fairdesk is the opposite: **one small app on your own server**, with the data encrypted in your own database.

| | Fairdesk |
|---|---|
| 🏠 **Hosting** | Your server, one `docker compose up` |
| 🔒 **Data** | Encrypted in your Postgres (AES-256-GCM) |
| 👀 **Tracking** | None. No cookies for visitors, no external scripts, fonts or CDNs |
| 👤 **Customer accounts** | Not needed. Customers get a personal link by email |
| 💸 **Cost** | Free and open source (AGPL-3.0) |

## ✨ Features

**For your customers**

- 📚 **Help center** with Markdown articles in German and English, table of contents and anchors
- 🔍 **Search** that jumps straight to the matching section
- 📝 **Report a problem** without an account, with attachments (images, PDF)
- 🔗 **Personal request link** to read answers, reply with files, mark it as solved, or simply reply by email
- 🔁 **Whose turn is it?** Every request says it, in the same words for customers and team
- 👍 **"Was this helpful?"** on every article, stored without IP or cookie
- 📱 **Installable web app (PWA)** from 320 px phones to desktop, light and dark mode
- 🎨 **Four color themes**, light and dark, one click in the inbox
- 🌍 **German and English** everywhere, team inbox included

**For your team**

- 📥 **Inbox** sorted by whose turn it is, with search, internal notes, keyboard shortcuts and a switch to see a request the way the customer does
- 👥 **Team roles:** admin, agent, read only, managed in the inbox
- 💬 **Canned replies** with `{name}` placeholder
- 🏷 **Request categories** you set up yourself in the inbox (German + English names, order, hide)
- ✉️ **Email in and out:** answers go out via SMTP, replies to `[#number]` land in the right request
- ⏱️ **SLA:** priorities, deadlines for first answer and resolution, optional working hours, mail before and after a deadline
- ⏰ **Reminder mail** for open requests nobody answered
- 📊 **Article feedback** overview
- 🎫 **Discord tickets** (optional): built-in bot with "Open ticket" button and private threads, answers from the inbox
- 🚨 **Outage banner** from your [Uptime Kuma](https://github.com/louislam/uptime-kuma) status page (optional)
- 🔑 **Sign-in by email link**, no passwords to leak. Optional: Google, GitHub or your own OIDC provider

**Security built in**

- Request fields, messages and attachments **encrypted at rest**, details in [docs/ENCRYPTION.md](docs/ENCRYPTION.md)
- Email replies only count if the sender **passes DMARC**
- **Spam protection without captcha:** time token, honeypot, rate limits, link limit
- Attachments checked by **content, not file name**, served in a sandbox
- Strict **Content Security Policy**, only the start page and articles are indexable

<div align="center">
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/inbox-dark.png">
  <img src="docs/inbox-light.png" alt="Fairdesk team inbox: list, conversation and details" width="900">
</picture>

<br>

<table>
  <tr>
    <td><img src="docs/mobile-start.png" alt="Start page on a phone" width="240"></td>
    <td><img src="docs/mobile-report.png" alt="Report a problem on a phone" width="240"></td>
    <td><img src="docs/mobile-request.png" alt="A request on a phone" width="240"></td>
  </tr>
  <tr>
    <td align="center"><sub>Start page</sub></td>
    <td align="center"><sub>Report a problem</sub></td>
    <td align="center"><sub>Your request</sub></td>
  </tr>
</table>
</div>

## 🚀 Quick start

You need a server with **Docker**, a **domain** and an **SMTP account** for sending mail.

```sh
git clone https://github.com/DrBroty/fairdesk.git
cd fairdesk
cp .env.example .env     # fill in, every line is explained
docker compose up -d
```

Fairdesk now runs on `127.0.0.1:3300`. Put a reverse proxy with HTTPS in front of it, for example [Caddy](https://caddyserver.com):

```caddy
support.example.com {
	reverse_proxy 127.0.0.1:3300
}
```

Open `https://support.example.com/anmelden`, enter your admin address and click the link in the mail. Done.

> [!IMPORTANT]
> Back up your `.env`. Without `DATA_KEY` and `DATA_INDEX_KEY` the requests cannot be decrypted, not even from a database backup.

📖 Full guide: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) (receiving mail, articles, updates, backups)

## ⚙️ Configuration

Everything is set in `.env`. The most important settings:

| Variable | Required | What it does |
|---|:---:|---|
| `PUBLIC_URL` | ✅ | Address of your help center |
| `PRODUCT_NAME` | ✅ | Name of your product, shown in titles and mails |
| `SUPPORT_ADMINS` | ✅ | Email addresses of your admins. Add more people in the inbox under *Team* |
| `SUPPORT_EMAIL` | ✅ | Address customers write to |
| `EMAIL_SMTP_URL` | ✅ | SMTP server for outgoing mail |
| `DATA_KEY`, `DATA_INDEX_KEY` | ✅ | Encryption keys |
| `IMPRINT_URL`, `PRIVACY_URL` | | Footer links (hidden when empty) |
| `STATUS_URL`, `STATUS_SOURCE` | | Status page link and outage banner |
| `APP_URL` | | Your app, for `@app/…` links in articles |
| `DISCORD_BOT_TOKEN`, `DISCORD_TICKET_CHANNEL` | | Discord tickets (off when empty) |
| `GOOGLE_…`, `GITHUB_…`, `OIDC_…` | | Sign-in buttons for Google, GitHub, your own OIDC provider |

All options with explanations: [`.env.example`](.env.example).

**Your own look:** pick one of four color themes in the inbox under *Look*. It also changes emails, Discord posts and the app icon.

<img src="docs/themes.png" alt="The four color themes: apricot, berry, butter, lilac" width="900">

Request categories are in the inbox under *Categories*, articles in `content/de` and `content/en`. Your own app icon: put `icon.svg`, `icon.png`, `logo-192.png`, `apple-touch-icon.png`, `maskable-192.png` and `maskable-512.png` into `apps/web/public/`, they win over the theme. Your own colors: `apps/web/src/themes.css`.

## 🛠 Development

Built with [Bun](https://bun.sh), React 19, React Router 7, Tailwind CSS 4 and PostgreSQL.

```sh
bun install
bun run build        # builds the web app
bun test             # needs PostgreSQL
bun run typecheck
```

Design rules: [DESIGN.md](DESIGN.md) (German).

Tests use `TEST_DATABASE_URL` (default `postgres://support:support@localhost:5432/supporttest`).

```
apps/server     Bun server: API, sign-in, requests, incoming mail, serves the web app
apps/web        Web app (PWA)
content/        Help articles in Markdown (de, en)
deploy/         Optional Cloudflare email worker for incoming mail
docs/           Self-hosting and encryption
```

## 🤝 Contributing

Issues and pull requests are welcome. Please run `bun test` and `bun run typecheck` before opening a PR.
Found a security problem? Please read [SECURITY.md](SECURITY.md) and do not open a public issue.

## 📄 License

[GNU AGPL-3.0](LICENSE). You may use, change and share Fairdesk freely.
If you run a **modified** version for others, you must offer them its source code. The footer has a "Source code" link for this, set `SOURCE_URL` to your fork.
