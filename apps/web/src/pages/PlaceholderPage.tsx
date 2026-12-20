interface PlaceholderPageProps {
  title: string;
  body: string;
  children?: React.ReactNode;
}

// Temporary page shell for P2-T7; the real screens land in P2-T8/P2-T9.
export function PlaceholderPage({
  title,
  body,
  children,
}: PlaceholderPageProps): React.JSX.Element {
  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <h1 className="text-[34px] leading-tight font-extrabold tracking-tight text-ink">{title}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{body}</p>
      {children}
    </section>
  );
}
