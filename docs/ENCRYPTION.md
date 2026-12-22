# Encryption of support data

AES-256-GCM. Keys only live in `.env` on the server, never in the database or the repository.

## What is encrypted

| Table | Columns |
|---|---|
| `tickets` | `email`, `name`, `subject` |
| `messages` | `body`, `author_name` (internal notes too) |
| `files` | `name`, `data` (the attachment itself) |
| `users` | `display_name` (name on the team, chosen in the account) |

Not encrypted: number, status, priority, category, timestamps, `meta` (app/build/language), type and size of attachments, article feedback, canned replies, team accounts (email address and role), category names.

## Keys (`.env`)

- `DATA_KEY`: 32 bytes base64 (`openssl rand -base64 32`). `DATA_KEY_VERSION` (default 1) numbers it, older keys stay as `DATA_KEY_V<n>`.
- `DATA_INDEX_KEY`: separate key for the blind index.
- **Back up `.env`.** Without the keys the data is unreadable, database backups included.
- If a key is missing, the app does not start. There is never a plaintext fallback.

## Format

Text: `v<version>:<base64url(IV | tag | ciphertext)>`. Files: 2 bytes version + IV + tag + ciphertext. The context (e.g. `messages:<id>:body`) is bound to the encryption: a value copied into another row cannot be decrypted.

## Search

- Exact email address (customer sign-in, spam limit): column `email_idx` = HMAC-SHA256 of the lower-cased address with `DATA_INDEX_KEY`.
- Inbox search field (number, subject, name, address): the 2000 newest requests are decrypted and filtered in memory. Fine for support volumes.

## Existing plaintext data

Column `enc_v`: 0 = plaintext (old), otherwise key version. On start, `datamigrate.ts` encrypts all rows with `enc_v = 0` (one transaction per row, safe to repeat) and again every hour. Both are readable.

## Rotation

`DATA_KEY_V1` = previous key, `DATA_KEY` = new key, `DATA_KEY_VERSION=2`. New values are v2, old ones stay readable. There is no tool yet to re-encrypt old values. `DATA_INDEX_KEY` must not be rotated without recomputing `email_idx`.

## Limits

Anyone with server access and the `.env` can read everything. The protection is against stolen database backups and database access without `.env`. Logs contain no request content.
