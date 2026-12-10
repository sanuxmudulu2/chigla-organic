export function PageHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <header>
      <h1 className="text-3xl font-semibold tracking-tight text-stone-900">{title}</h1>
      {sub && <p className="mt-2 text-base text-stone-500">{sub}</p>}
    </header>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
  compact = false,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <section className={`lift rounded-2xl border border-stone-200 bg-white shadow-sm ${compact ? "p-4" : "p-6"} ${className}`}>
      {(title || action) && (
        <div className={`flex items-center justify-between gap-3 ${compact ? "mb-3" : "mb-4"}`}>
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{children}</div>;
}

export function Pill({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
        ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
      }`}
    >
      {children}
    </span>
  );
}
