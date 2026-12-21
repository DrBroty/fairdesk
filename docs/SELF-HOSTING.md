# Self-hosting Fairdesk

You need: a server with Docker, a domain (e.g. `support.example.com`), an SMTP account for sending mail.

## 1. Configure

```sh
git clone https://github.com/DrBroty/fairdesk.git && cd fairdesk
cp .env.example .env
chmod 600 .env
```

Fill in `.env`. Generate secrets:

```sh
openssl rand -base64 32   # run once each for POSTGRES_PASSWORD, INTERN_SECRET, DATA_KEY, DATA_INDEX_KEY
```

> **Back up `.env`** (e.g. in a password manager). Without `DATA_KEY` and `DATA_INDEX_KEY` all requests are unreadable, database backups included. Never change these two keys. See [ENCRYPTION.md](./ENCRYPTION.md).

In production the app refuses to start if `INTERN_SECRET` (min. 32 characters), `SUPPORT_ADMINS` or `EMAIL_SMTP_URL` is missing. Without `DATA_KEY`/`DATA_INDEX_KEY` it never starts.

## 2. Start

```sh
docker compose up -d
curl http://127.0.0.1:3300/api/health
```

## 3. HTTPS

Fairdesk listens on `127.0.0.1:3300`. Example for [Caddy](https://caddyserver.com):

```
support.example.com {
	reverse_proxy 127.0.0.1:3300
}
```

The proxy must **set** `X-Forwarded-For` to the visitor's address, not append to it. The spam limits per connection use its first entry. Caddy does this by default. In nginx use `proxy_set_header X-Forwarded-For $remote_addr;`.

## 4. Sign in

Open `https://support.example.com/anmelden`, enter an address from `SUPPORT_ADMINS`, click the link in the mail. The team inbox is at `/admin`.
Anyone removed from `SUPPORT_ADMINS` loses access immediately.
Customers can sign in the same way to see all their requests (only addresses that already have a request get a link).

### Team and roles

Admins add more people in the inbox under **Team** (`/admin/team`). Changes apply immediately.

| Role | May |
|---|---|
| Admin | everything, including team, deadlines, categories, canned replies and deleting requests |
| Agent | read and answer requests, write notes, change status, priority and topic |
| Read only | read requests and article feedback |

Addresses in `SUPPORT_ADMINS` are always admins and cannot be changed in the app, so you cannot lock yourself out. New people get no email: they sign in with their address. Admins and agents get notification mails, read only does not.

### Deadlines (SLA, optional)

Off by default. Admins turn it on in the inbox under **Deadlines (SLA)** (`/admin/sla`), there is nothing to set in `.env`.

- Every request has a priority: low, normal (default), high or urgent. Admins and agents change it in the request. Customers do not see it.
- Per priority you set how many hours the team has for the **first answer** and for the **resolution** (request closed). Leave a field empty for no deadline.
- The clock runs only while a request is *open*. After your answer it stops until the customer writes again.
- With **working hours** (days, from, to, time zone) only that time counts. With 9:00 to 17:00, 8 hours are one full working day. Public holidays are not taken into account.
- The inbox lists open requests by deadline. Admins and agents get one mail when the last quarter of a deadline starts and one when it has passed.
- Changing deadlines or working hours applies to all open requests at once.

### Sign in with Google, GitHub or OIDC (optional)

Off by default. Each provider you configure adds a button on `/anmelden`. The rule stays the same as for the mail link: team addresses from `SUPPORT_ADMINS` get the inbox, other addresses only get in if they already have a request. Only an address the provider has **verified** counts. The flow uses Authorization Code with PKCE and a `state` cookie.

| Provider | Where to create the client | Redirect / callback URL | `.env` |
|---|---|---|---|
| Google | Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application) | `https://support.example.com/api/auth/oauth/google/callback` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| GitHub | GitHub → Settings → Developer settings → OAuth Apps | `https://support.example.com/api/auth/oauth/github/callback` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| Your own OIDC (Keycloak, Authentik, Zitadel, …) | in your identity provider, scopes `openid email` | `https://support.example.com/api/auth/oauth/oidc/callback` | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_NAME` |

- GitHub: the account's **primary, verified** address is used.
- OIDC: the provider must send `email_verified: true` from its userinfo endpoint. `OIDC_ISSUER` is the address without `/.well-known/openid-configuration`.
- Microsoft accounts are not offered on purpose: their tokens do not reliably say whether the address was verified.
- Using a provider means your visitors talk to that provider when they click its button. Mention it in your privacy policy.

## 5. Receiving mail (optional)

Customers can always answer via their personal link. To also receive mail sent to `SUPPORT_EMAIL`, something has to post incoming mail to `POST /api/intern/mail` with header `authorization: <INTERN_SECRET>` and JSON:

```json
{ "email": "<raw RFC 822 mail>", "from": "envelope sender", "to": "envelope recipient", "dmarc": "pass", "headerFrom": "sender domain" }
```

A reply only joins an existing request if `dmarc` is `pass`, `headerFrom` matches the From address and the subject contains `[#number]`. Otherwise it is ignored (safe default).

**With Cloudflare Email Routing:** create a Worker from [`deploy/email-worker.js`](../deploy/email-worker.js) with the variables `SUPPORT_URL`, `INTERN_SECRET` (secret) and `FALLBACK_TO`. Then route `SUPPORT_EMAIL` to that Worker. Test it: send a mail, then reply to the answer and check it lands in the same request.

## 6. Discord tickets (optional)

Fairdesk has a small Discord bot built in. People click **Open ticket** in a channel, fill in a short form and get a **private thread** that only they and your team can see. Messages in the thread land in the inbox, your answers from the inbox appear in the thread. Closing and reopening works in both directions.

> Discord is a third-party service: messages in ticket threads are stored by Discord too. Mention this in your privacy policy.

1. [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → **Bot** → copy the token into `DISCORD_BOT_TOKEN`.
2. On the **Bot** page turn on **Message Content Intent** (needed to read messages in ticket threads).
3. Leave **Interactions Endpoint URL** on the General Information page **empty**. Buttons and forms then arrive over the bot connection, so Fairdesk needs no public Discord endpoint.
4. Invite the bot: **OAuth2 → URL Generator**, scope `bot`, permissions *View Channels*, *Send Messages*, *Send Messages in Threads*, *Create Private Threads*, *Manage Threads*, *Read Message History*, *Embed Links*. Open the URL and pick your server.
5. In Discord turn on **Developer Mode** (User Settings → Advanced), then right-click the ticket channel → **Copy Channel ID** → `DISCORD_TICKET_CHANNEL`. Same for your team role → `DISCORD_TEAM_ROLE`.
6. Restart: `docker compose up -d`. The bot posts the **Open ticket** message into the channel once.

Good to know:

- One open ticket per person at a time.
- Your team needs to see the thread: either the role is mentionable (the bot mentions it in every new ticket) or it has *Manage Threads*.
- Messages from members with `DISCORD_TEAM_ROLE` count as support answers.
- Locking the thread in Discord closes the request, unlocking reopens it. Threads that only archive after inactivity stay open.
- Attachments in Discord are not copied, the inbox shows their file names.

## 7. Help articles

Articles live in `content/de` and `content/en` (same file name in both). Header:

```md
---
title: Getting started
description: One sentence.
group: hilfe
order: 1
---
```

Headings need an anchor for search jumps: `## Title {#anchor}`. Links into your app: `[Settings](@app/settings)` (uses `APP_URL`). Raw HTML is not allowed. After changes: `docker compose up -d --build`.

## 8. Updates and backups

```sh
git pull && docker compose up -d --build
docker compose exec postgres pg_dump -U fairdesk fairdesk > backup-$(date +%F).sql
```

The database schema only ever grows (no renames or drops), so updates do not need manual migrations.

## Your branding

- Name: `PRODUCT_NAME`. Logo and icons: replace the files in `apps/web/public/` and `apps/web/src/components/logo.tsx`, then rebuild.
- Colors: `apps/web/src/colors.css`.
- Request categories (topics in "Report a problem" and Discord): in the inbox under **Kategorien**. Add, rename (German + English), reorder, hide. Hidden ones keep their old requests. "Etwas anderes / Something else" always stays (fallback for mail).

## All settings

See the comments in [`.env.example`](../.env.example).
