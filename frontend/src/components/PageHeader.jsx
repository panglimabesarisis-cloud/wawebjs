function Title({ text }) {
  const words = String(text).split(" ");
  if (words.length < 2) return <span className="text-[#F5A524]">{text}</span>;
  return <>{words.slice(0, -1).join(" ")} <span className="text-[#F5A524]">{words[words.length - 1]}</span></>;
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between fade-up">
      <div>
        <h1 className="font-display text-4xl uppercase leading-none text-slate-900 sm:text-5xl" data-testid="page-title"><Title text={title} /></h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm text-slate-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className = "", testId }) {
  return (
    <section data-testid={testId} className={`rounded-2xl border border-slate-200 bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ children, testId }) {
  return <div data-testid={testId} className="px-4 py-10 text-center text-sm text-slate-500">{children}</div>;
}
