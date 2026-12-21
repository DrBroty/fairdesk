/** Fairdesk mark (same as public/icon.svg): two halves of one bubble, the person asking (lilac) and support (green) */
export function SupportLogo({ className, tile }: { className?: string; /** on a white tile: same colors in dark mode too */ tile?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <path d="M244 96v252H128l-80 72V192a96 96 0 0 1 96-96z" fill="#b9a3ff" />
      <path d="M268 96v252h116l80 72V192a96 96 0 0 0-96-96z" fill={tile ? "#0f4a3c" : "var(--support)"} />
    </svg>
  );
}
