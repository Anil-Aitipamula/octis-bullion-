"use client";

import React, { useMemo, useState, useTransition } from "react";
import Decimal from "decimal.js";
import { BookOpen, Loader2, Printer, Search } from "lucide-react";
import { getOutstandingMasterAction } from "@/lib/actions/outstanding-actions";
import type { OutstandingBook, OutstandingRow } from "@/lib/services/outstanding-service";
import { outstandingMeaning, sumOutstanding } from "@/lib/outstanding-sign";
import type { ShopMoneyBalances } from "@/lib/shop-money";
import { formatCurrency, formatDate, formatGrams } from "@/lib/utils/helpers";

type LedgerChoice = "ALL" | OutstandingBook;

const LEDGERS: Array<{ id: LedgerChoice; label: string }> = [
  { id: "ALL", label: "All ledgers" },
  { id: "GOLD", label: "Gold" },
  { id: "SILVER", label: "Silver" },
  { id: "CASH", label: "Cash" },
];

function shows(choice: LedgerChoice, book: OutstandingBook): boolean {
  return choice === "ALL" || choice === book;
}

function formatBookAmount(book: OutstandingBook, value: string): string {
  return book === "CASH" ? formatCurrency(value) : formatGrams(value);
}

export function OutstandingClient({
  initialRows,
  shopMoney,
}: {
  initialRows: OutstandingRow[];
  shopMoney: Pick<ShopMoneyBalances, "cash" | "bank" | "totalMoney">;
}) {
  const [rows, setRows] = useState(initialRows);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [appliedFrom, setAppliedFrom] = useState("");
  const [appliedTo, setAppliedTo] = useState("");
  const [search, setSearch] = useState("");
  const [ledger, setLedger] = useState<LedgerChoice>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [portrait, setPortrait] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) => {
      const name = row.name.toLowerCase();
      const phone = (row.phone || "").toLowerCase();
      return name.includes(query) || phone.includes(query);
    });
  }, [rows, search]);

  const totals = useMemo(() => sumOutstanding(visible), [visible]);
  const selected = visible.find((row) => row.id === selectedId) || null;
  const ledgerLines = selected
    ? selected.lines.filter((line) => shows(ledger, line.book))
    : [];

  const load = (from: string, to: string) => {
    setError(null);
    startTransition(async () => {
      const result = await getOutstandingMasterAction({
        dateFrom: from || null,
        dateTo: to || null,
      });
      if (!result.success || !result.data) {
        setError(result.success ? "Failed to load outstanding" : result.error);
        return;
      }
      setRows(result.data.rows);
      setAppliedFrom(result.data.dateFrom || "");
      setAppliedTo(result.data.dateTo || "");
    });
  };

  const viewAll = () => {
    setDateFrom("");
    setDateTo("");
    setSearch("");
    setLedger("ALL");
    setSelectedId(null);
    load("", "");
  };

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          @page { size: ${portrait ? "A4 portrait" : "A4 landscape"}; margin: 12mm; }
          body * { visibility: hidden !important; }
          #outstanding-print, #outstanding-print * { visibility: visible !important; }
          #outstanding-print {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white;
            color: black;
          }
        }
      `}</style>

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            Date from
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="mt-1 block rounded-xl border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            Date to
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="mt-1 block rounded-xl border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
            />
          </label>
          <button
            type="button"
            onClick={() => load(dateFrom, dateTo)}
            disabled={pending}
            className="rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-50"
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply"}
          </button>
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            Ledger
            <select
              aria-label="Ledger"
              value={ledger}
              onChange={(event) => setLedger(event.target.value as LedgerChoice)}
              className="mt-1 block rounded-xl border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {LEDGERS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!selected}
            onClick={() => selected && document.getElementById("outstanding-ledger")?.scrollIntoView({ behavior: "smooth" })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Ledger
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search party or contact"
              aria-label="Search party or contact"
              className="w-56 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-input)] py-1.5 pl-7 pr-2 text-xs text-[var(--text-primary)]"
            />
          </div>
          <button type="button" onClick={viewAll} className="rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
            View All
          </button>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <input type="checkbox" checked={portrait} onChange={(event) => setPortrait(event.target.checked)} />
            Portrait
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C59A58] px-3 py-1.5 text-xs font-semibold text-black"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <div id="outstanding-print" className="space-y-3">
        <div className="hidden print:block">
          <h1 className="text-lg font-bold">Outstanding Master</h1>
          <p className="text-xs">
            {appliedFrom || appliedTo
              ? `Documents dated ${appliedFrom || "beginning"} to ${appliedTo || "latest"}.`
              : "All posted documents, including party opening debit and credit."}
            {" "}A positive party figure is Debit: the party owes the business (BAKI). A negative figure is Credit: the business owes the party (JAMA). Opening balances are included. Shop cash and bank are not.
            {" "}{portrait ? "Portrait." : "Landscape."}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {shows(ledger, "GOLD") ? <TotalCard label="Gold total" book="GOLD" value={totals.gold} /> : null}
          {shows(ledger, "SILVER") ? <TotalCard label="Silver total" book="SILVER" value={totals.silver} /> : null}
          {shows(ledger, "CASH") ? <TotalCard label="Party outstanding" book="CASH" value={totals.cash} /> : null}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <TotalCard label="Shop cash" book="CASH" value={shopMoney.cash} meaning="Shop drawer. Not a party balance." />
          <TotalCard label="Shop bank" book="CASH" value={shopMoney.bank} meaning="Posted non-cash modes together. Not a party balance." />
          <TotalCard label="Cash and bank" book="CASH" value={shopMoney.totalMoney} meaning="Shop money only." />
        </div>

        <p className="text-[11px] text-[var(--text-muted)] print:text-black">
          {visible.length} {visible.length === 1 ? "party" : "parties"}.
          {" "}A positive party figure is Debit: the party owes the business (BAKI). A negative figure is Credit: the business owes the party (JAMA).
          {" "}Opening debit and opening credit are included. Gold and silver stay in grams. Shop cash and shop bank are not added to a party.
          {" "}A date range uses the same formulas on documents inside the range, and includes an opening only when its date is inside the range.
        </p>

        <div className="overflow-x-auto rounded-2xl border border-[var(--border-primary)]">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-[var(--bg-card)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2">Party name</th>
                <th className="px-3 py-2">Contact</th>
                {shows(ledger, "GOLD") ? <th className="px-3 py-2 text-right">Gold JAMA / BAKI</th> : null}
                {shows(ledger, "SILVER") ? <th className="px-3 py-2 text-right">Silver JAMA / BAKI</th> : null}
                {shows(ledger, "CASH") ? <th className="px-3 py-2 text-right">Debit / Credit</th> : null}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-[var(--text-muted)]">No parties match this view.</td>
                </tr>
              ) : visible.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => setSelectedId(row.id)}
                  className={`cursor-pointer border-t border-[var(--border-primary)] ${selectedId === row.id ? "bg-[#C59A58]/10" : ""}`}
                >
                  <td className="px-3 py-2 font-semibold text-[var(--text-primary)]">
                    {row.name}
                    {!row.isActive ? <span className="ml-2 text-[10px] font-medium text-[var(--text-muted)]">Inactive</span> : null}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{row.phone || "—"}</td>
                  {shows(ledger, "GOLD") ? <AmountCell book="GOLD" value={row.gold} /> : null}
                  {shows(ledger, "SILVER") ? <AmountCell book="SILVER" value={row.silver} /> : null}
                  {shows(ledger, "CASH") ? <AmountCell book="CASH" value={row.cash} /> : null}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--border-primary)] bg-[var(--bg-card)] font-semibold">
                <td className="px-3 py-2" colSpan={2}>Total for this view</td>
                {shows(ledger, "GOLD") ? <td className="px-3 py-2 text-right font-mono">{formatGrams(totals.gold)}</td> : null}
                {shows(ledger, "SILVER") ? <td className="px-3 py-2 text-right font-mono">{formatGrams(totals.silver)}</td> : null}
                {shows(ledger, "CASH") ? <td className="px-3 py-2 text-right font-mono">{formatCurrency(totals.cash)}</td> : null}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <section id="outstanding-ledger" className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#C59A58]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {selected ? `${selected.name} ledger` : "Party ledger"}
          </h2>
        </div>
        {!selected ? (
          <p className="text-xs text-[var(--text-muted)]">Select a party, then use Ledger. The closing figures are the same single-sign balances as the list.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              {selected.phone || "No contact"} · {selected.type}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {shows(ledger, "GOLD") ? <TotalCard label="Gold JAMA / BAKI" book="GOLD" value={selected.gold} /> : null}
              {shows(ledger, "SILVER") ? <TotalCard label="Silver JAMA / BAKI" book="SILVER" value={selected.silver} /> : null}
              {shows(ledger, "CASH") ? <TotalCard label="Debit / Credit" book="CASH" value={selected.cash} /> : null}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Ledger</th>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Detail</th>
                    <th className="py-2 text-right">Document amount</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-[var(--text-muted)]">No posted documents in this view.</td>
                    </tr>
                  ) : ledgerLines.map((line) => (
                    <tr key={line.id} className="border-t border-[var(--border-primary)]">
                      <td className="py-2 pr-3">{formatDate(line.date)}</td>
                      <td className="py-2 pr-3">{line.book === "CASH" ? "Cash" : line.book === "GOLD" ? "Gold" : "Silver"}</td>
                      <td className="py-2 pr-3">{line.reference}</td>
                      <td className="py-2 pr-3 text-[var(--text-secondary)]">{line.detail}</td>
                      <td className="py-2 text-right font-mono">{formatBookAmount(line.book, line.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function TotalCard({
  label,
  book,
  value,
  meaning,
}: {
  label: string;
  book: OutstandingBook;
  value: string;
  meaning?: string;
}) {
  const negative = new Decimal(value || 0).isNegative();
  const caption = meaning || (book === "CASH" ? outstandingMeaning(value) : "Party metal. Not rupees.");
  return (
    <div className="rounded-xl border border-[var(--border-primary)] px-3 py-2">
      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{label}</div>
      <div className={`mt-1 font-mono text-sm font-bold ${negative ? "text-amber-500" : "text-[var(--text-primary)]"}`}>{formatBookAmount(book, value)}</div>
      <div className="text-[10px] text-[var(--text-muted)]">{caption}</div>
    </div>
  );
}

function AmountCell({ book, value }: { book: OutstandingBook; value: string }) {
  const negative = new Decimal(value || 0).isNegative();
  return (
    <td className="px-3 py-2 text-right">
      <div className={`font-mono font-semibold ${negative ? "text-amber-500" : "text-[var(--text-primary)]"}`}>
        {formatBookAmount(book, value)}
      </div>
      <div className="text-[10px] text-[var(--text-muted)]">{book === "CASH" ? outstandingMeaning(value) : "Party metal. Not rupees."}</div>
    </td>
  );
}
