// „Hat das geholfen?“ unter Hilfe-Artikeln. Ohne Anmeldung, ohne IP oder Cookie in der Datenbank.
import { sql } from "./db";

export const MAX_COMMENT = 500;

export async function saveFeedback(slug: string, lang: string, helpful: boolean, comment: string) {
  await sql`INSERT INTO support.feedback (slug, lang, helpful, comment) VALUES (${slug}, ${lang}, ${helpful}, ${comment.slice(0, MAX_COMMENT)})`;
}

/** Zahlen je Artikel (letzte 90 Tage) und die neuesten Hinweise „Was hat gefehlt?“ */
export async function feedbackStats() {
  const perArticle = (await sql`
    SELECT slug, count(*) FILTER (WHERE helpful)::int AS yes, count(*) FILTER (WHERE NOT helpful)::int AS no
    FROM support.feedback WHERE created_at > now() - interval '90 days'
    GROUP BY slug ORDER BY count(*) FILTER (WHERE NOT helpful) DESC, count(*) DESC`) as { slug: string; yes: number; no: number }[];
  const comments = (await sql`
    SELECT slug, lang, comment, created_at AS "createdAt" FROM support.feedback
    WHERE comment <> '' ORDER BY created_at DESC LIMIT 50`) as { slug: string; lang: string; comment: string; createdAt: Date }[];
  return { perArticle, comments };
}
