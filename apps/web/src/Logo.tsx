/**
 * Loadline mark: an L built from load-line marks. Amber is the risk zone,
 * teal the waterline, ink (currentColor) the safe load below it. Keep in sync with
 * `public/favicon.svg`.
 */
export function Logo({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect x="6" y="2" width="26" height="6" rx="3" fill="#f59e0b" />
      <rect x="6" y="11" width="26" height="6" rx="3" fill="#0e9594" />
      <rect x="6" y="20" width="26" height="6" rx="3" fill="currentColor" />
      <rect x="6" y="29" width="26" height="6" rx="3" fill="currentColor" />
      <rect x="6" y="38" width="26" height="6" rx="3" fill="currentColor" />
      <rect x="6" y="47" width="26" height="6" rx="3" fill="currentColor" />
      <rect x="36" y="47" width="22" height="6" rx="3" fill="currentColor" />
      <rect x="6" y="56" width="26" height="6" rx="3" fill="currentColor" />
      <rect x="36" y="56" width="22" height="6" rx="3" fill="currentColor" />
    </svg>
  );
}
