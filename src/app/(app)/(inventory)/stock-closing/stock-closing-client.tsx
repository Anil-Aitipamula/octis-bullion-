"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { postStockClosingAdjustmentAction, recordStockClosingAction } from "@/backend/actions/stock-closing-actions";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopDayKey } from "@/shared/utils/dates";

export function StockClosingClient({
  metals,
  rows,
  admin,
}: {
  metals: Array<{ id: string; name: string; code: string; purities: Array<{ id: string; label: string }> }>;
  rows: Array<{ id: string; closingDate: string; metalId: string; purityId: string; expectedWeight: string; physicalWeight: string; differenceWeight: string; notes: string | null; adjustmentId: string | null }>;
  admin: boolean;
}) {
  const router = useRouter();
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const [error, setError] = useState("");
  const { dateFrom, dateTo } = useUrlDateRange();
  const purities = metals.find((metal) => metal.id === metalId)?.purities || [];
  const visible = useMemo(
    () => rows.filter((row) => inDateRange(row.closingDate, dateFrom, dateTo)),
    [rows, dateFrom, dateTo]
  );

  return (
    <div className="space-y-4">
      <DateFilterBar />
      <form className="grid grid-cols-1 sm:grid-cols-5 gap-2" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const result = await recordStockClosingAction({
          closingDate: String(form.get("closingDate") || ""),
          metalId,
          purityId: String(form.get("purityId") || ""),
          physicalWeight: String(form.get("physicalWeight") || ""),
          notes: String(form.get("notes") || ""),
        });
        if (!result.success) setError(result.error || "Save failed");
        else { setError(""); router.refresh(); }
      }}>
        <input name="closingDate" type="date" required className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <select value={metalId} onChange={(event) => setMetalId(event.target.value)} className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs">
          {metals.map((metal) => <option key={metal.id} value={metal.id}>{metal.name}</option>)}
        </select>
        <select name="purityId" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs">
          {purities.map((purity) => <option key={purity.id} value={purity.id}>{purity.label}</option>)}
        </select>
        <input name="physicalWeight" required placeholder="Physical grams" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
        <button className="rounded-lg border border-[var(--border-primary)] text-xs font-bold">Save count</button>
        <input name="notes" placeholder="Notes" className="sm:col-span-5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Date</th><th>Expected</th><th>Physical</th><th>Difference</th><th>Adjustment</th></tr></thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="p-2">{shopDayKey(row.closingDate)}</td>
                <td className="font-mono">{row.expectedWeight}</td>
                <td className="font-mono">{row.physicalWeight}</td>
                <td className="font-mono">{row.differenceWeight}</td>
                <td>
                  {row.adjustmentId ? "Posted" : admin ? (
                    <button type="button" className="font-semibold" onClick={() => postStockClosingAdjustmentAction(row.id).then((result) => { if (!result.success) setError(result.error || "Post failed"); else router.refresh(); })}>Post adjustment</button>
                  ) : "Admin"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
