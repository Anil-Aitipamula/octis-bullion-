"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  convertEstimateAction,
  createOperationalRecordAction,
  exportOperationalCsvAction,
  fulfilOrderAction,
  operationalHistoryAction,
  updateOperationalRecordAction,
} from "@/backend/actions/operational-actions";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { shopCalendarDay, shopDayKey } from "@/shared/utils/dates";

export interface DeskRow {
  id: string;
  recordNumber: string;
  date: string;
  partyName: string | null;
  counterpartyId: string | null;
  title: string | null;
  detail: string | null;
  weight: string | null;
  amount: string | null;
  dueDate: string | null;
  status: string;
  metalId: string | null;
  purityId: string | null;
  ratePerGram: string | null;
  fulfilledWeight: string | null;
  linkedSaleId: string | null;
}

const inputClass = "rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-1.5 text-xs";

export function DeskClient({
  kind,
  role,
  rows,
  parties,
  metals,
  sales,
  filters,
  statuses,
}: {
  kind: string;
  role: string;
  rows: DeskRow[];
  parties: Array<{ id: string; name: string }>;
  metals: Array<{ id: string; name: string; purities: Array<{ id: string; name: string }> }>;
  sales: Array<{ id: string; invoiceNumber: string; counterpartyId: string | null; weightGrams: string }>;
  filters: { q: string; status: string; dateFrom: string; dateTo: string };
  statuses: string[];
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [detail, setDetail] = useState<DeskRow | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; action: string; previousStatus: string | null; newStatus: string | null; detail: string | null; createdAt: string }>>([]);
  const trade = kind === "order" || kind === "estimate";

  function payload(form: FormData) {
    return {
      kind,
      date: String(form.get("date") || shopCalendarDay(new Date())),
      partyName: parties.find((party) => party.id === String(form.get("counterpartyId") || ""))?.name || String(form.get("partyName") || ""),
      counterpartyId: String(form.get("counterpartyId") || ""),
      title: String(form.get("title") || ""),
      detail: String(form.get("detail") || ""),
      weight: String(form.get("weight") || ""),
      amount: String(form.get("amount") || ""),
      dueDate: String(form.get("dueDate") || ""),
      metalId: String(form.get("metalId") || ""),
      purityId: String(form.get("purityId") || ""),
      ratePerGram: String(form.get("ratePerGram") || ""),
      status: String(form.get("status") || ""),
    };
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <DateFilterBar />
        <form className="flex flex-wrap gap-2" action={`/desk/${kind}`}>
          <input name="q" defaultValue={filters.q} placeholder="Search number, party, title" className={`${inputClass} min-w-48`} />
          <select name="status" defaultValue={filters.status} className={inputClass}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select>
          {filters.dateFrom ? <input type="hidden" name="dateFrom" value={filters.dateFrom} /> : null}
          {filters.dateTo ? <input type="hidden" name="dateTo" value={filters.dateTo} /> : null}
          <button className="rounded-lg border border-[var(--border-primary)] px-3 text-xs font-bold">Filter</button>
        </form>
      </div>
      <form className="grid grid-cols-2 gap-2 lg:grid-cols-6" onSubmit={async (event) => {
        event.preventDefault();
        const result = await createOperationalRecordAction(payload(new FormData(event.currentTarget)));
        if (!result.success) setError(result.error || "Save failed");
        else { setError(""); event.currentTarget.reset(); router.refresh(); }
      }}>
        <input name="date" type="date" required defaultValue={shopCalendarDay(new Date())} className={inputClass} />
        <select name="counterpartyId" className={inputClass}><option value="">Party</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}</select>
        <input name="partyName" placeholder="Name if not in the list" className={inputClass} />
        <input name="title" placeholder="Title or item" className={inputClass} />
        {trade && <select name="metalId" className={inputClass}><option value="">Metal</option>{metals.map((metal) => <option key={metal.id} value={metal.id}>{metal.name}</option>)}</select>}
        {trade && <select name="purityId" className={inputClass}><option value="">Purity</option>{metals.flatMap((metal) => metal.purities.map((purity) => <option key={purity.id} value={purity.id}>{metal.name} {purity.name}</option>))}</select>}
        <input name="weight" placeholder="Weight g" className={`${inputClass} font-mono`} />
        {trade && <input name="ratePerGram" placeholder="Rate / g" className={`${inputClass} font-mono`} />}
        <input name="amount" placeholder="Amount" className={`${inputClass} font-mono`} />
        <input name="dueDate" type="date" className={inputClass} />
        <input name="detail" placeholder="Detail" className={`${inputClass} lg:col-span-2`} />
        <button className="rounded-lg border border-[var(--border-primary)] text-xs font-bold">Save</button>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-xs font-bold" onClick={() => window.print()}>Print</button>
        <button type="button" className="rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-xs font-bold" onClick={async () => {
          const result = await exportOperationalCsvAction(kind, { q: filters.q, status: filters.status, dateFrom: filters.dateFrom, dateTo: filters.dateTo });
          if (!result.success || !result.csv) { setError(result.error || "Export failed"); return; }
          const blob = new Blob([result.csv], { type: "text/csv" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = `${kind}-register.csv`;
          link.click();
        }}>Export</button>
      </div>
      <div id="register-print" className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">No.</th><th>Date</th><th>Party</th><th>Title</th><th>Weight</th><th>Done</th><th>Amount</th><th>Status</th><th className="print:hidden"></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border-primary)]">
                <td className="p-2 font-mono">{row.recordNumber}</td>
                <td>{shopDayKey(row.date)}</td>
                <td>{row.partyName || "—"}</td>
                <td>{row.title || row.detail || "—"}</td>
                <td className="font-mono">{row.weight || "—"}</td>
                <td className="font-mono">{row.fulfilledWeight || "—"}</td>
                <td className="font-mono">{row.amount || "—"}</td>
                <td>{row.status}</td>
                <td className="space-x-2 whitespace-nowrap p-2 print:hidden">
                  <button type="button" className="font-semibold" onClick={() => setDetail(row)}>Open</button>
                  <button type="button" className="font-semibold" onClick={async () => { setDetail(row); const result = await operationalHistoryAction(row.id); if (result.success) setHistory(result.rows.map((item) => ({ ...item, createdAt: new Date(item.createdAt).toISOString() }))); }}>History</button>
                  {!row.linkedSaleId && row.status !== "CANCELLED" && <button type="button" className="font-semibold" onClick={() => setEditing(editing === row.id ? null : row.id)}>Edit</button>}
                  {kind === "estimate" && row.status === "OPEN" && <button type="button" className="font-semibold" onClick={async () => { const result = await convertEstimateAction(row.id); setError(result.success ? "" : result.error || "Conversion failed"); router.refresh(); }}>Convert</button>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="p-3 text-[var(--text-muted)]" colSpan={9}>No saved records match this filter.</td></tr>}
          </tbody>
        </table>
      </div>
      {detail && (
        <section className="rounded-xl border border-[var(--border-primary)] p-3 text-xs">
          <p className="font-mono font-bold">{detail.recordNumber} · {detail.status}</p>
          <p>{detail.partyName || "No party"} · {detail.title || "No title"}</p>
          <p className="font-mono">Weight {detail.weight || "—"} · Fulfilled {detail.fulfilledWeight || "0"} · Amount {detail.amount || "—"} · Rate {detail.ratePerGram || "—"}</p>
          <p>{detail.detail || "No detail"}</p>
          {detail.linkedSaleId && <p>Linked sale {detail.linkedSaleId}</p>}
          {kind === "order" && detail.status !== "FULFILLED" && detail.status !== "CANCELLED" && (
            <form className="mt-2 flex gap-2" onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const result = await fulfilOrderAction(detail.id, String(form.get("saleId")), String(form.get("weight")));
              setError(result.success ? "" : result.error || "Fulfilment failed");
              router.refresh();
            }}>
              <select name="saleId" required className={inputClass}><option value="">Posted sale</option>{sales.map((sale) => <option key={sale.id} value={sale.id}>{sale.invoiceNumber} · {sale.weightGrams} g</option>)}</select>
              <input name="weight" required placeholder="Weight to fulfil" className={`${inputClass} font-mono`} />
              <button className="rounded-lg border border-[var(--border-primary)] px-2 font-bold">Fulfil</button>
            </form>
          )}
          {history.length > 0 && <ul className="mt-2 space-y-1">{history.map((item) => <li key={item.id}>{item.createdAt.slice(0, 16)} {item.action} {item.previousStatus || "—"} → {item.newStatus || "—"} {item.detail || ""}</li>)}</ul>}
        </section>
      )}
      {editing && rows.filter((row) => row.id === editing).map((row) => (
        <form key={row.id} className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-primary)] p-3 lg:grid-cols-6" onSubmit={async (event) => {
          event.preventDefault();
          const result = await updateOperationalRecordAction(row.id, payload(new FormData(event.currentTarget)));
          if (!result.success) setError(result.error || "Update failed");
          else { setEditing(null); router.refresh(); }
        }}>
          <input name="date" type="date" required defaultValue={shopDayKey(row.date)} className={inputClass} />
          <select name="counterpartyId" defaultValue={row.counterpartyId || ""} className={inputClass}><option value="">Party</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}</select>
          <input name="title" defaultValue={row.title || ""} className={inputClass} />
          <input name="weight" defaultValue={row.weight || ""} className={`${inputClass} font-mono`} />
          <input name="ratePerGram" defaultValue={row.ratePerGram || ""} className={`${inputClass} font-mono`} />
          <input name="amount" defaultValue={row.amount || ""} className={`${inputClass} font-mono`} />
          <input name="detail" defaultValue={row.detail || ""} className={`${inputClass} lg:col-span-2`} />
          <select name="status" defaultValue={row.status} className={inputClass}>{statuses.filter((status) => role === "ADMIN" || status !== "CANCELLED").map((status) => <option key={status}>{status}</option>)}</select>
          <button className="rounded-lg border border-[var(--border-primary)] text-xs font-bold">Save edit</button>
        </form>
      ))}
    </div>
  );
}
