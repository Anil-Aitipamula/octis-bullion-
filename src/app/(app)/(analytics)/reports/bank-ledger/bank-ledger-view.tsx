"use client";

import Link from "next/link";
import { Suspense, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ReportPanel } from "@/frontend/components/reports/report-panel";
import { ReportSearchBox } from "@/frontend/components/reports/report-search-box";
import { BankLedgerChips, LedgerBankCell } from "@/frontend/components/reports/bank-ledger-chips";
import { exportReport, type ReportExportFormat } from "@/shared/utils/report-export";
import { formatCurrency, formatDate } from "@/shared/utils/helpers";
import { BANK_LEDGER_UNASSIGNED } from "@/shared/domain/ledger-constants";
import type { MoneyLedgerRow } from "@/backend/services/ledger-report-service";
import { setLedgerOpeningAction } from "@/backend/actions/payment-actions";

type Report = {
  dateFrom: string | null;
  dateTo: string | null;
  bankAccountId: string | null;
  openingBalance: string;
  closingBalance: string;
  totals: { in: string; out: string };
  rows: MoneyLedgerRow[];
  banks: Array<{
    id: string;
    label: string;
    bankName: string;
    accountName: string;
    accountReference: string;
    active: boolean;
    closingBalance: string;
    openingBalance?: string;
  }>;
  unassignedBalance: string;
  hasUnassigned: boolean;
};

export function BankLedgerView({
  report,
  isAdmin = false,
}: {
  report: Report;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const showBank = report.banks.length > 0 && !report.bankAccountId;
  const bankLabel = report.bankAccountId
    ? report.banks.find((b) => b.id === report.bankAccountId)?.label ||
      (report.bankAccountId === BANK_LEDGER_UNASSIGNED ? "Not assigned" : "")
    : "";

  const editableBanks = useMemo(
    () => report.banks.filter((b) => b.id !== BANK_LEDGER_UNASSIGNED),
    [report.banks],
  );
  const [bankId, setBankId] = useState(
    report.bankAccountId && report.bankAccountId !== BANK_LEDGER_UNASSIGNED
      ? report.bankAccountId
      : editableBanks[0]?.id || "",
  );
  const selected = editableBanks.find((b) => b.id === bankId);
  const [amount, setAmount] = useState(selected?.openingBalance || "0.00");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [search, setSearch] = useState("");
  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter((row) =>
      row.isOpeningBalance ||
      [row.date, row.status, row.bankName, row.fundClassification, row.description, row.paymentNumber].join(" ").toLowerCase().includes(q),
    );
  }, [report.rows, search]);
  const visibleTotals = useMemo(() => {
    const activity = visibleRows.filter((row) => !row.isOpeningBalance);
    const inn = activity.reduce((sum, row) => sum + Number(row.bankIn || 0), 0);
    const out = activity.reduce((sum, row) => sum + Number(row.bankOut || 0), 0);
    const close = visibleRows.length > 0 ? visibleRows[visibleRows.length - 1].balance : report.openingBalance;
    return search.trim() ? { inn, out, close } : { inn: Number(report.totals.in), out: Number(report.totals.out), close: report.closingBalance };
  }, [report.closingBalance, report.openingBalance, report.totals.in, report.totals.out, search, visibleRows]);

  const handleExport = (format: ReportExportFormat) => {
    const dateStr = new Date().toISOString().split("T")[0];
    exportReport(format, {
      filename: `bullion-bank-ledger-${dateStr}`,
      title: bankLabel ? `Bank Ledger - ${bankLabel}` : "Bank Transaction Ledger",
      rows: visibleRows,
      columns: [
        { header: "Date", accessor: (r) => r.date },
        { header: "Status", accessor: (r) => r.status },
        ...(showBank
          ? [{ header: "Bank", accessor: (r: Report["rows"][number]) => r.bankName || "Not assigned" }]
          : []),
        { header: "Fund", accessor: (r) => r.fundClassification },
        { header: "Description", accessor: (r) => r.description },
        { header: "Bank In (+)", accessor: (r) => r.bankIn },
        { header: "Bank Out (-)", accessor: (r) => r.bankOut },
        { header: "Running Balance", accessor: (r) => r.balance },
      ],
    });
  };

  function onSelectBank(id: string) {
    setBankId(id);
    const row = editableBanks.find((b) => b.id === id);
    setAmount(row?.openingBalance || "0.00");
    setMsg(null);
    setErr(null);
  }

  function saveOpening() {
    if (!bankId) {
      setErr("Select a bank account");
      return;
    }
    setMsg(null);
    setErr(null);
    start(async () => {
      const res = await setLedgerOpeningAction({
        ledger: "bank",
        bankAccountId: bankId,
        amount,
      });
      if (!res.success) {
        setErr(res.error || "Could not save opening");
        return;
      }
      setMsg("Bank opening saved");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {isAdmin && editableBanks.length > 0 && (
        <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
          <h3 className="text-sm font-bold text-[var(--brown)]">Fix bank opening balance</h3>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Same opening used on Bank Accounts. Capital introduction and drawings through bank modes post into this ledger.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <label className="text-xs">
              Bank account
              <select
                className="input-gold mt-1 w-full"
                value={bankId}
                onChange={(e) => onSelectBank(e.target.value)}
              >
                {editableBanks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Opening amount
              <input
                className="input-gold mt-1 w-full font-mono"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending || !bankId}
                onClick={saveOpening}
                className="btn-gold w-full rounded-lg px-3 py-2 text-sm disabled:opacity-50"
              >
                {pending ? "Saving…" : "Save opening"}
              </button>
            </div>
          </div>
          {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
          {msg && <p className="mt-2 text-xs text-emerald-700">{msg}</p>}
        </div>
      )}

      <ReportPanel
        title={bankLabel ? `Bank Ledger — ${bankLabel}` : "Bank Transaction Ledger"}
        showDates
        onGenerate={() => router.refresh()}
        onExport={handleExport}
        exportDisabled={visibleRows.length === 0}
        extra={
          <>
            <ReportSearchBox value={search} onChange={setSearch} placeholder="Search bank ledger" />
            <Suspense fallback={null}>
              <BankLedgerChips
                value={report.bankAccountId || ""}
                banks={report.banks}
                hasUnassigned={report.hasUnassigned}
                unassignedBalance={report.unassignedBalance}
              />
            </Suspense>
          </>
        }
      >
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Status</th>
              {showBank ? <th>Bank</th> : null}
              <th>Fund</th>
              <th>Description</th>
              <th className="text-right">Bank In (+)</th>
              <th className="text-right">Bank Out (-)</th>
              <th className="text-right">Running Balance</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={showBank ? 8 : 7}
                  className="py-10 text-center text-sm font-medium"
                  style={{ color: "#c9a96e" }}
                >
                  Adjust date range and filters, then click Generate Report.
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.id} className={row.isCancelled ? "opacity-60 line-through" : undefined}>
                  <td className="whitespace-nowrap font-mono">{formatDate(row.date)}</td>
                  <td>
                    {row.isOpeningBalance ? (
                      <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                        OPENING
                      </span>
                    ) : row.status === "REVERSAL" ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        REVERSAL
                      </span>
                    ) : row.isCancelled ? (
                      <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        CANCELLED
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">—</span>
                    )}
                  </td>
                  {showBank ? (
                    <td>
                      <LedgerBankCell bankName={row.bankName} isOpening={row.isOpeningBalance} />
                    </td>
                  ) : null}
                  <td>{row.fundClassification}</td>
                  <td className="max-w-[28rem]">
                    {row.href && !row.isOpeningBalance ? (
                      <Link
                        href={row.href}
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--gs-primary)] hover:underline"
                      >
                        {row.description}
                      </Link>
                    ) : (
                      <span className="font-medium">{row.description}</span>
                    )}
                  </td>
                  <td className="text-right font-mono">
                    {Number(row.bankIn) > 0 ? formatCurrency(row.bankIn) : "—"}
                  </td>
                  <td className="text-right font-mono">
                    {Number(row.bankOut) > 0 ? formatCurrency(row.bankOut) : "—"}
                  </td>
                  <td className="text-right font-mono font-extrabold text-[var(--gs-primary)]">
                    {formatCurrency(row.balance)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {visibleRows.length > 0 ? (
            <tfoot>
              <tr className="table-gold-sticky-foot">
                <td colSpan={showBank ? 5 : 4} className="uppercase text-[var(--brown-light)]">
                  Period total
                </td>
                <td className="text-right font-mono">{formatCurrency(visibleTotals.inn)}</td>
                <td className="text-right font-mono">{formatCurrency(visibleTotals.out)}</td>
                <td className="text-right font-mono text-[var(--gs-primary)]">
                  {formatCurrency(visibleTotals.close)}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportPanel>
    </div>
  );
}
