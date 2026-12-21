import type { LucideIcon } from "lucide-react";

const TONES: Record<string, string> = {
  gold: "bg-[var(--gs-primary)]/12 text-[var(--gs-primary)] ring-1 ring-[var(--gs-primary)]/20",
  brown: "bg-[var(--brown)]/12 text-[var(--brown)] ring-1 ring-[var(--brown)]/20",
  warm: "bg-[var(--cream-dark)] text-[var(--brown-light)] ring-1 ring-[var(--gs-border)]",
  alert: "bg-red-500/10 text-red-700 ring-1 ring-red-500/20",
  success: "bg-green-500/10 text-green-700 ring-1 ring-green-500/20",
};

/** Gold Shop–style KPI tile */
export function GsKpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "gold",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-3 sm:p-4 transition-all hover:border-[var(--gs-primary)]/40 hover:shadow-sm">
      <div className="flex items-start gap-2.5">
        {Icon && (
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONES[tone] || TONES.gold}`}
          >
            <Icon size={15} strokeWidth={2.25} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">
            {label}
          </p>
          <p className="mt-0.5 break-words font-mono text-lg font-bold leading-snug tracking-tight text-[var(--text-primary)] sm:text-xl">
            {value}
          </p>
          {sub != null && sub !== "" && (
            <div className="mt-0.5 text-[10px] leading-snug text-[var(--text-tertiary)]">
              {sub}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function GsKpiGrid({
  children,
  cols = 4,
}: {
  children: React.ReactNode;
  cols?: 2 | 3 | 4 | 5;
}) {
  const colClass =
    cols === 5
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      : cols === 3
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
        : cols === 2
          ? "grid-cols-1 sm:grid-cols-2"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";
  return <div className={`grid min-w-0 gap-3 ${colClass}`}>{children}</div>;
}
