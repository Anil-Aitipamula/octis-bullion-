export default function DashboardLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-8 w-40 rounded-lg bg-[var(--bg-secondary)]" />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)]" />
        ))}
      </div>
    </div>
  );
}
