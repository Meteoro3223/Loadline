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
    <section className="rounded-2xl bg-white p-6 shadow">
      <h1 className="text-2xl font-bold text-[#0a2a5e]">{title}</h1>
      <p className="mt-2 max-w-prose text-sm text-slate-600">{body}</p>
      {children}
    </section>
  );
}
