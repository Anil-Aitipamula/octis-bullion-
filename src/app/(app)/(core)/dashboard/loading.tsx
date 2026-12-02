export default function DashboardLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-8 w-40 rounded-lg bg-[var(--cream-dark)]" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]"
          />
        ))}
      </div>
    </div>
  );
}
