import Link from "next/link";
import { cn } from "@/lib/utils";

/** A labelled figure for summary strips. Fixed min-height so cards don't jump. */
export function Stat({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface px-4 py-3">
      <p className="text-[calc(12px*var(--text-scale,1))] font-medium uppercase tracking-wide text-faint">
        {label}
      </p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums text-ink">{children}</p>
      {hint && <p className="mt-0.5 text-[calc(12px*var(--text-scale,1))] text-faint">{hint}</p>}
    </div>
  );
}

/** A row link used by list screens: hover/press highlight, min 44px on touch. */
export function RowLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "chrome pressable-row block border-b border-line px-4 py-3 transition-colors duration-150 last:border-b-0 hover:bg-raised",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <span className="text-faint">{children}</span>;
}
