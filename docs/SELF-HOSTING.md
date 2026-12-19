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

## 4. Sign in

Open `https://support.example.com/anmelden`, enter an address from `SUPPORT_ADMINS`, click the link in the mail. The team inbox is at `/admin`.
Anyone removed from `SUPPORT_ADMINS` loses access immediately.
Customers can sign in the same way to see all their requests (only addresses that already have a request get a link).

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

## 6. Help articles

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

## 7. Updates and backups

```sh
git pull && docker compose up -d --build
docker compose exec postgres pg_dump -U fairdesk fairdesk > backup-$(date +%F).sql
```

The database schema only ever grows (no renames or drops), so updates do not need manual migrations.

## Your branding

- Name: `PRODUCT_NAME`. Logo and icons: replace the files in `apps/web/public/` and `apps/web/src/components/logo.tsx`, then rebuild.
- Colors: `apps/web/src/colors.css`.

## All settings

See the comments in [`.env.example`](../.env.example).
