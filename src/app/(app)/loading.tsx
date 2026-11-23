export default function AppLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 rounded-lg bg-[var(--bg-secondary)]" />
      <div className="h-64 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)]" />
    </div>
  );
}
