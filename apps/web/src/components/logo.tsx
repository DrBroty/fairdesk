/** Fairdesk mark (like public/icon.svg): speech bubble with a check mark */
export function SupportLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" fill="none" className={className} aria-hidden="true">
      <rect x="5" y="5" width="502" height="502" rx="115" fill="#fff" stroke="#d9dee6" strokeWidth="10" />
      <path d="M164 120h184a52 52 0 0 1 52 52v116a52 52 0 0 1-52 52H236l-72 58v-58a52 52 0 0 1-52-52V172a52 52 0 0 1 52-52z" fill="#0f766e" />
      <path d="M196 232l40 40 80-86" stroke="#fff" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
