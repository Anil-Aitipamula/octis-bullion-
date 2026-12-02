"use client";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { PageHeader } from "@/frontend/components/layout/page-header";

export default function TouchPage() {
  const [gross, setGross] = useState("");
  const [touch, setTouch] = useState("");
  const [point, setPoint] = useState("");
  const preview = useMemo(() => {
    if (!gross.trim() || !touch.trim()) return "";
    try {
      return new Decimal(gross).times(touch).div(100).toFixed(4);
    } catch {
      return "";
    }
  }, [gross, touch]);
  return (
    <div className="space-y-4">
      <PageHeader title="Touch form" subtitle="Preview only. Fine weight = gross × touch / 100. Point is not applied. Nothing is saved onto an exchange." />
      <div className="grid max-w-xl grid-cols-1 gap-2 sm:grid-cols-3">
        <input value={gross} onChange={(event) => setGross(event.target.value)} placeholder="Gross grams" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
        <input value={touch} onChange={(event) => setTouch(event.target.value)} placeholder="Touch" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
        <input value={point} onChange={(event) => setPoint(event.target.value)} placeholder="Point, not applied" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
      </div>
      <p className="font-mono text-sm">Fine weight preview: {preview || "—"}{point.trim() ? ` · point ${point} is shown only` : ""}</p>
    </div>
  );
}
