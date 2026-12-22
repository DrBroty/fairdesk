import { SQL } from "bun";
import { config } from "./config";

export const sql = new SQL(config.databaseUrl, { max: 10 });

/**
 * Tables in their own schema "support" (own database, with backup).
 * Only ADD (old and new version briefly run together during an update): new columns with
 * ADD COLUMN IF NOT EXISTS, never rename or drop.
 */
export async function migrate() {
  await sql.unsafe(`
    CREATE SCHEMA IF NOT EXISTS support;

    CREATE TABLE IF NOT EXISTS support.users (
      id text PRIMARY KEY,               -- admin:<mail> (team) or kunde:<mail> (customer)
      username text NOT NULL,
      email text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS support.sessions (
      token_hash text PRIMARY KEY,       -- only the SHA-256 of the cookie
      user_id text NOT NULL REFERENCES support.users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON support.sessions(user_id);

    -- request number to read out and for mail subjects: [#1001]
    CREATE SEQUENCE IF NOT EXISTS support.ticket_number START 1001;

    CREATE TABLE IF NOT EXISTS support.tickets (
      id uuid PRIMARY KEY,
      number bigint NOT NULL UNIQUE DEFAULT nextval('support.ticket_number'),
      user_id text REFERENCES support.users(id) ON DELETE SET NULL,  -- unused (customers have no account)
      email text NOT NULL,               -- answers go here (without an account)
      name text NOT NULL DEFAULT '',
      subject text NOT NULL,
      category text NOT NULL DEFAULT 'anderes',
      status text NOT NULL DEFAULT 'open',   -- open (waiting for support) | answered (waiting for the customer) | closed
      source text NOT NULL DEFAULT 'web',    -- web | mail | discord
      access_hash text UNIQUE,           -- personal link without an account (/anfrage#<token>), only the hash
      meta jsonb NOT NULL DEFAULT '{}',  -- device, build, page
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS tickets_user ON support.tickets(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS tickets_status ON support.tickets(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS tickets_email ON support.tickets(lower(email), created_at DESC);

    CREATE TABLE IF NOT EXISTS support.messages (
      id uuid PRIMARY KEY,
      ticket_id uuid NOT NULL REFERENCES support.tickets(id) ON DELETE CASCADE,
      author text NOT NULL,              -- customer | support | note (internal, only the team sees it) | system (notice from the app)
      user_id text REFERENCES support.users(id) ON DELETE SET NULL,
      author_name text NOT NULL DEFAULT '',
      body text NOT NULL,
      via text NOT NULL DEFAULT 'web',   -- web | mail
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS messages_ticket ON support.messages(ticket_id, created_at);

    -- reminder about open requests without an answer (reminders.ts)
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS reminded_at timestamptz;

    -- canned replies in the inbox (snippets.ts)
    CREATE TABLE IF NOT EXISTS support.snippets (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    -- attachments (images, PDF) from "Report a problem" (files.ts). key = secret part of the address
    CREATE TABLE IF NOT EXISTS support.files (
      id uuid PRIMARY KEY,
      ticket_id uuid NOT NULL REFERENCES support.tickets(id) ON DELETE CASCADE,
      message_id uuid REFERENCES support.messages(id) ON DELETE CASCADE,
      key text NOT NULL UNIQUE,
      name text NOT NULL,
      type text NOT NULL,
      size int NOT NULL,
      data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS files_message ON support.files(message_id);

    -- encryption (datacrypt.ts): enc_v = 0 plaintext (old), otherwise key version. Columns stay the same (only add).
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS enc_v smallint NOT NULL DEFAULT 0;
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS email_idx text;   -- blind index of the mail address
    ALTER TABLE support.messages ADD COLUMN IF NOT EXISTS enc_v smallint NOT NULL DEFAULT 0;
    ALTER TABLE support.files ADD COLUMN IF NOT EXISTS enc_v smallint NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS tickets_email_idx ON support.tickets(email_idx, created_at DESC);

    -- "Did this help?" below help articles (feedback.ts)
    CREATE TABLE IF NOT EXISTS support.feedback (
      id bigserial PRIMARY KEY,
      slug text NOT NULL,
      lang text NOT NULL,
      helpful boolean NOT NULL,
      comment text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS feedback_slug ON support.feedback(slug, created_at DESC);

    -- tickets from Discord (discord/bot.ts): thread ID of the private ticket thread, remembered bot messages
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS discord_thread text UNIQUE;
    CREATE TABLE IF NOT EXISTS support.discord_state (
      key text PRIMARY KEY,
      value text NOT NULL
    );

    -- request categories (categories.ts), managed in the inbox. Default list only on the very first start.
    CREATE TABLE IF NOT EXISTS support.categories (
      id text PRIMARY KEY,
      label_de text NOT NULL,
      label_en text NOT NULL,
      position int NOT NULL DEFAULT 0,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO support.categories (id, label_de, label_en, position)
      SELECT * FROM (VALUES
        ('anmeldung', 'Anmelden & Konto', 'Sign-in & account', 1),
        ('fehler', 'Etwas geht nicht', 'Something doesn''t work', 2),
        ('frage', 'Frage zur Nutzung', 'How do I …?', 3),
        ('abrechnung', 'Bezahlung & Rechnung', 'Billing & payment', 4),
        ('idee', 'Idee oder Wunsch', 'Idea or wish', 5),
        ('anderes', 'Etwas anderes', 'Something else', 6)
      ) AS d(id, label_de, label_en, position)
      WHERE NOT EXISTS (SELECT 1 FROM support.categories);
    -- "anderes" must always exist (fallback)
    INSERT INTO support.categories (id, label_de, label_en, position) VALUES ('anderes', 'Etwas anderes', 'Something else', 999) ON CONFLICT (id) DO NOTHING;

    -- team with roles (team.ts). Addresses in SUPPORT_ADMINS are not listed here, they are always admin.
    CREATE TABLE IF NOT EXISTS support.team (
      email text PRIMARY KEY,
      role text NOT NULL CHECK (role IN ('admin', 'agent', 'viewer')),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    -- SLA (sla.ts): priority, first answer, clock (stopped while not open), notices already sent
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS first_reply_at timestamptz;
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS paused_at timestamptz;
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS pauses jsonb NOT NULL DEFAULT '[]';   -- [[from, to], …]
    ALTER TABLE support.tickets ADD COLUMN IF NOT EXISTS sla_sent text[] NOT NULL DEFAULT '{}';
    -- fill in requests from before the update (matches nothing afterwards)
    UPDATE support.tickets t SET first_reply_at = m.at
      FROM (SELECT ticket_id, min(created_at) AS at FROM support.messages WHERE author = 'support' GROUP BY ticket_id) m
      WHERE m.ticket_id = t.id AND t.first_reply_at IS NULL;
    UPDATE support.tickets SET paused_at = updated_at WHERE status <> 'open' AND paused_at IS NULL;

    -- settings made in the inbox (e.g. 'sla')
    CREATE TABLE IF NOT EXISTS support.settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL
    );

    -- name on the team, chosen in the account (auth.ts), always encrypted, '' = none
    ALTER TABLE support.users ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';

    -- sign-in links (auth.ts): usable once, 15 minutes
    CREATE TABLE IF NOT EXISTS support.login_links (
      token_hash text PRIMARY KEY,
      email text NOT NULL,
      expires_at timestamptz NOT NULL
    );
  `);
}
