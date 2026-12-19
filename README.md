# Fairdesk

**Self-hosted, privacy-friendly help center and ticket system.**
Help articles, "Report a problem" and an inbox for your team. No tracking, no third-party scripts, data encrypted at rest.

[Deutsch](./README.de.md)

![Fairdesk start page](docs/screenshot.png)

## Features

- **Help center:** articles in Markdown (German + English), full-text search that jumps to the right section, "Was this helpful?" without cookies.
- **Report a problem:** no customer account needed. Attachments (images, PDF, checked by content). Spam protection without captcha (time token, honeypot, rate limits).
- **Personal request link:** customers get a link by mail and can read answers and reply there or by mail.
- **Team inbox:** answers, internal notes, status, canned replies, reminder mail for open requests. Sign-in by mail link, no passwords.
- **Mail in and out:** answers go out by SMTP. Replies to `[#number]` land in the right request, only if the sender passes DMARC.
- **Encrypted:** request fields, messages and attachments are encrypted in the database (AES-256-GCM). Details: [docs/ENCRYPTION.md](docs/ENCRYPTION.md).
- **Outage banner** from your Uptime Kuma status page (optional).
- **PWA:** works on phones from 320 px, tablet and desktop, light and dark.
- **Search engines:** only the start page and articles are indexable, everything else is `noindex`.

## Quick start (Docker)

```sh
git clone https://github.com/DrBroty/fairdesk.git && cd fairdesk
cp .env.example .env      # fill in, see comments
docker compose up -d
```

Then put a reverse proxy with HTTPS in front of `127.0.0.1:3300`.
Full guide: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## Development

Needs [Bun](https://bun.sh) and PostgreSQL.

```sh
bun install
bun run build        # builds apps/web/dist
bun test             # needs Postgres, see TEST_DATABASE_URL
bun run typecheck
```

Tests use `TEST_DATABASE_URL` (default `postgres://support:support@localhost:5432/supporttest`).

| Folder | What |
|---|---|
| `apps/server` | Bun server: API, sign-in, requests, incoming mail, serves the web app |
| `apps/web` | PWA: React 19, React Router 7, Tailwind 4 |
| `content/de`, `content/en` | Help articles (Markdown) |
| `deploy/` | Optional Cloudflare email worker for incoming mail |
| `docs/` | Self-hosting, encryption |

Note: code comments and the team inbox are currently in German. The customer side is German and English.

## License

[AGPL-3.0](./LICENSE). If you run a modified version for others, you must offer them its source code (the footer has a "Source code" link, set `SOURCE_URL`).
