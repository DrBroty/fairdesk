// Cloudflare Email Worker for your support address (optional, one way to receive mail).
// Forwards every mail to Fairdesk (POST /api/intern/mail). If that fails (app down, error),
// or the mail should also reach the operator (keepCopy, e.g. attachments), it goes to FALLBACK_TO.
// Setup: docs/SELF-HOSTING.md → "Receiving mail".
//
// Worker variables (Settings → Variables and Secrets):
//   SUPPORT_URL   = https://support.example.com
//   INTERN_SECRET = same value as INTERN_SECRET in Fairdesk's .env (as a secret)
//   FALLBACK_TO   = an address verified in Cloudflare Email Routing (e.g. the operator's)

const MAX_BYTES = 25 * 1024 * 1024;

/** dmarc=pass und header.from aus dem Authentication-Results-Header, den Cloudflare ergänzt. Fehlt er: null. */
export function parseAuth(headers) {
    const ar = headers.get("authentication-results");
    if (!ar) return null;
    const m = ar.match(/\bdmarc=(\w+)/i);
    const hf = ar.match(/header\.from=([^\s;]+)/i);
    return { dmarc: m ? m[1].toLowerCase() : null, headerFrom: hf ? hf[1].toLowerCase() : null };
}

export default {
    async email(message, env) {
        const fallback = async (why) => {
            console.error("support-worker:", why);
            if (env.FALLBACK_TO) await message.forward(env.FALLBACK_TO);
            else message.setReject("Support ist gerade nicht erreichbar. Bitte später noch einmal.");
        };
        if (message.rawSize > MAX_BYTES) return message.setReject("Mail ist zu groß (höchstens 25 MB).");
        let raw;
        try {
            raw = await new Response(message.raw).text();
        } catch (e) {
            return fallback(`Mail nicht lesbar: ${e}`);
        }
        const auth = parseAuth(message.headers);
        let res;
        try {
            res = await fetch(`${env.SUPPORT_URL}/api/intern/mail`, {
                method: "POST",
                headers: { authorization: env.INTERN_SECRET, "content-type": "application/json" },
                body: JSON.stringify({ email: raw, from: message.from, to: message.to, ...(auth ? auth : { dmarc: null, headerFrom: null }) }),
                signal: AbortSignal.timeout(20_000),
            });
        } catch (e) {
            return fallback(`App nicht erreichbar: ${e}`);
        }
        if (!res.ok) return fallback(`App antwortet ${res.status}`);
        const data = await res.json().catch(() => ({}));
        // ignoriert (z. B. Absender nicht geprüft) oder Anhänge: Kopie an den Betreiber
        if (data.keepCopy && env.FALLBACK_TO) await message.forward(env.FALLBACK_TO);
    },
};
