// English versions of the API's error messages. err() (http-util.ts) sends both: { error, errorEn }.
// The web app shows errorEn when the page is in English. New message = add it here (a test checks this).
const EN: Record<string, string> = {
  "Anfrage gibt es nicht.": "This request does not exist.",
  "Anhänge kaputt.": "Attachments are broken.",
  "Anhänge zusammen höchstens 10 MB.": "Attachments together at most 10 MB.",
  "Antwort fehlt.": "Answer is missing.",
  "active fehlt.": "active is missing.",
  "Artikel gibt es nicht.": "This article does not exist.",
  "Bitte beschreibe das Problem etwas genauer (mindestens 10 Zeichen).": "Please describe the problem in a bit more detail (at least 10 characters).",
  "Bitte deine eigene Mail-Adresse eingeben.": "Please enter your own email address.",
  "Bitte eine gültige Mail-Adresse eingeben. Dorthin kommt die Antwort.": "Please enter a valid email address. The answer goes there.",
  "Bitte eine gültige Mail-Adresse eingeben.": "Please enter a valid email address.",
  "Bitte einen Betreff eingeben (mindestens 3 Zeichen).": "Please enter a subject (at least 3 characters).",
  "Bitte einen Namen eingeben.": "Please enter a name.",
  "Bitte einen Text eingeben.": "Please enter a text.",
  "Bitte einen Titel eingeben.": "Please enter a title.",
  "Bitte einmal neu laden.": "Please reload the page once.",
  "Bitte etwas schreiben.": "Please write something.",
  "Code fehlt.": "Code is missing.",
  "Danke, das reicht für heute.": "Thanks, that's enough for today.",
  "Das ging sehr schnell. Bitte kurz warten und noch einmal senden.": "That was very fast. Please wait a moment and send again.",
  "Der Link gilt nicht mehr. Bitte einen neuen anfordern.": "This link no longer works. Please request a new one.",
  "Dieser Link gilt nicht. Bitte prüfe, ob er vollständig ist.": "This link does not work. Please check that it is complete.",
  "Dafür fehlt dir die Berechtigung.": "You do not have permission for that.",
  "Diese Adresse steht in SUPPORT_ADMINS und ist immer Admin.": "This address is in SUPPORT_ADMINS and is always an admin.",
  "Diese Anfrage hat schon sehr viele Anhänge. Bitte ohne Anhang senden.": "This request already has very many attachments. Please send without one.",
  "Diese Person ist nicht im Team.": "This person is not on the team.",
  "Dieses Thema gibt es nicht.": "This theme does not exist.",
  "Diese Rolle gibt es nicht.": "This role does not exist.",
  "Ein Anhang ist leer.": "An attachment is empty.",
  "Ein Anhang ist zu groß (höchstens 5 MB).": "An attachment is too large (at most 5 MB).",
  "Falscher Schlüssel.": "Wrong key.",
  "Gerade kommen sehr viele Anfragen. Bitte später noch einmal.": "Very many requests right now. Please try again later.",
  "Heute schon sehr viele Nachrichten. Bitte morgen wieder.": "Very many messages today already. Please try again tomorrow.",
  "Kategorie gibt es nicht.": "This category does not exist.",
  "Mail fehlt.": "Email is missing.",
  "Nachricht oder Anhänge sind zu groß.": "Message or attachments are too large.",
  "Nicht angemeldet.": "Not signed in.",
  "Nicht erlaubt.": "Not allowed.",
  "Nicht gefunden.": "Not found.",
  "Nur Bilder (PNG, JPG, WebP, GIF) und PDF.": "Only images (PNG, JPG, WebP, GIF) and PDF.",
  "Nur für den Support.": "Support team only.",
  "Reihenfolge passt nicht. Bitte Seite neu laden.": "The order does not match. Please reload the page.",
  "Schlüssel gilt nicht.": "Key does not work.",
  "Bitte Fristen zwischen 1 Minute und 1 Jahr eingeben.": "Please enter deadlines between 1 minute and 1 year.",
  "Bitte mindestens einen Arbeitstag auswählen.": "Please choose at least one working day.",
  "Das Ende der Arbeitszeit muss nach dem Beginn liegen.": "Working hours must end after they start.",
  "Die Frist für die Lösung muss mindestens so lang sein wie die für die erste Antwort.": "The resolution deadline must be at least as long as the one for the first answer.",
  "Diese Zeitzone gibt es nicht.": "This time zone does not exist.",
  "Seite bitte neu laden und noch einmal senden.": "Please reload the page and send again.",
  "Serverfehler.": "Server error.",
  "Textbaustein gibt es nicht.": "This canned reply does not exist.",
  "Von dieser Adresse kamen heute schon mehrere Anfragen. Bitte warte auf unsere Antwort.": "Several requests came from this address today. Please wait for our answer.",
  "Zu viele Anfragen von diesem Anschluss. Bitte in einer Stunde noch einmal.": "Too many requests from this connection. Please try again in an hour.",
  "Zu viele Versuche. Bitte in einer Stunde noch einmal.": "Too many attempts. Please try again in an hour.",
  "„Etwas anderes“ bleibt immer da (für Mails und unbekannte Themen).": "“Something else” always stays (for mail and unknown topics).",
};

/** messages with a number */
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Bitte höchstens (\d+) Links\.$/, (m) => `Please use at most ${m[1]} links.`],
  [/^Höchstens (\d+) sichtbare Kategorien\.$/, (m) => `At most ${m[1]} visible categories.`],
  [/^Höchstens (\d+) Anhänge\.$/, (m) => `At most ${m[1]} attachments.`],
  [/^Höchstens (\d+) Personen im Team\.$/, (m) => `At most ${m[1]} people on the team.`],
  [/^Höchstens (\d+) Textbausteine\.$/, (m) => `At most ${m[1]} canned replies.`],
];

/** English message, otherwise undefined (the app then shows the German one) */
export function errorEn(de: string): string | undefined {
  if (EN[de]) return EN[de];
  for (const [re, f] of PATTERNS) {
    const m = de.match(re);
    if (m) return f(m);
  }
  return undefined;
}

/** for tests only: all known German messages */
export const knownErrors = () => Object.keys(EN);
