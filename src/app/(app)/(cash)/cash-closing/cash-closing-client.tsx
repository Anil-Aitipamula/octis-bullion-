"use client";

import React, { useState, useMemo } from "react";
import {
  Wallet,
  CheckCircle2,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  History,
  Lock,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  getCashSummaryForDateAction,
  recordCashClosingAction,
} from "@/backend/actions/cash-closing-actions";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange } from "@/shared/utils/dates";

interface SerializedSummary {
  closingDate: string;
  openingBalance: string;
  totalCashReceived: string;
  totalCashPaid: string;
  expectedBalance: string;
  paymentReceiptsCount: number;
  paymentDisbursementsCount: number;
  cashSalesCount: number;
  cashPurchasesCount: number;
}

interface SerializedClosing {
  id: string;
  closingDate: string;
  shift: string;
  openingBalance: string;
  totalCashReceived: string;
  totalCashPaid: string;
  expectedBalance: string;
  physicalBalance: string;
  difference: string;
  status: "BALANCED" | "EXCESS" | "SHORTAGE";
  denominations: Record<string, number>;
  notes: string | null;
  createdAt: string;
  closedBy: {
    id: string;
    name: string;
    email: string;
  } | null;
}

interface Props {
  initialSummary: SerializedSummary;
  initialClosings: SerializedClosing[];
  userRole: string;
  userName: string;
}

const NOTE_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

export function CashClosingClient({
  initialSummary,
  initialClosings,
  userRole,
  userName,
}: Props) {
  const router = useRouter();
  const [closings, setClosings] = useState<SerializedClosing[]>(initialClosings);
  const { dateFrom, dateTo } = useUrlDateRange();
  const visibleClosings = useMemo(
    () => closings.filter((c) => inDateRange(c.closingDate, dateFrom, dateTo)),
    [closings, dateFrom, dateTo]
  );
  const [selectedDate, setSelectedDate] = useState(initialSummary.closingDate);
  const [shift, setShift] = useState<"FULL_DAY" | "MORNING" | "EVENING">("FULL_DAY");
  const [summary, setSummary] = useState<SerializedSummary>(initialSummary);
  const [openingBalance, setOpeningBalance] = useState(initialSummary.openingBalance);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Physical Counts Map
  const [counts, setCounts] = useState<Record<string, number>>({
    "500": 0,
    "200": 0,
    "100": 0,
    "50": 0,
    "20": 0,
    "10": 0,
    "5": 0,
    "2": 0,
    "1": 0,
    coins: 0,
  });

  // Re-fetch summary when date changes
  const handleDateChange = async (newDate: string) => {
    setSelectedDate(newDate);
    setError(null);

    const res = await getCashSummaryForDateAction(newDate);

    if (res.success && res.data) {
      setSummary({
        closingDate: res.data.closingDate,
        openingBalance: res.data.openingBalance.toString(),
        totalCashReceived: res.data.totalCashReceived.toString(),
        totalCashPaid: res.data.totalCashPaid.toString(),
        expectedBalance: res.data.expectedBalance.toString(),
        paymentReceiptsCount: res.data.paymentReceiptsCount,
        paymentDisbursementsCount: res.data.paymentDisbursementsCount,
        cashSalesCount: res.data.cashSalesCount,
        cashPurchasesCount: res.data.cashPurchasesCount,
      });
      setOpeningBalance(res.data.openingBalance.toString());
    } else {
      setError(res.error || "Failed to load summary for selected date");
    }
  };

  const handleCountChange = (key: string, val: string) => {
    const num = parseInt(val) || 0;
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, num),
    }));
  };

  const formatInr = (value: number) =>
    value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Calculations
  const calculations = useMemo(() => {
    const openNum = parseFloat(openingBalance) || 0;
    const recvNum = parseFloat(summary.totalCashReceived) || 0;
    const paidNum = parseFloat(summary.totalCashPaid) || 0;
    const expected = openNum + recvNum - paidNum;

    let physical = 0;
    for (const d of NOTE_DENOMINATIONS) {
      physical += (counts[d.toString()] || 0) * d;
    }
    physical += counts.coins || 0;

    const diff = physical - expected;
    let status: "BALANCED" | "EXCESS" | "SHORTAGE" = "BALANCED";
    if (diff > 0.01) status = "EXCESS";
    else if (diff < -0.01) status = "SHORTAGE";

    return {
      expected,
      physical,
      diff,
      status,
      expectedNegative: expected < -0.01,
    };
  }, [openingBalance, summary.totalCashReceived, summary.totalCashPaid, counts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    const res = await recordCashClosingAction({
      closingDate: selectedDate,
      shift,
      openingBalance,
      totalCashReceived: summary.totalCashReceived,
      totalCashPaid: summary.totalCashPaid,
      denominations: counts,
      notes,
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to close cash drawer");
      return;
    }

    setSuccess(
      `Drawer closed successfully for ${selectedDate} (${shift}). Status: ${calculations.status}.`
    );
    router.refresh();
  };

  const historyEmpty =
    closings.length === 0
      ? "No cash drawer closings recorded yet."
      : visibleClosings.length === 0
        ? "No closings in this date range"
        : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-4">
      {/* Top Banner & Date Controls */}
      <div className="flex shrink-0 flex-col gap-3 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--gs-primary)]/30 bg-[var(--gs-primary)]/15 text-[var(--gs-primary)]">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--brown)]">
              Cash Counter Closing Session
            </h3>
            <p className="truncate text-xs text-[var(--brown-light)]">
              Cashier: <span className="font-semibold text-[var(--text-primary)]">{userName}</span> • Role: {userRole}
            </p>
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <label className="font-semibold text-[var(--brown-light)]">Date:</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="rounded-lg border border-[var(--gs-border)] bg-white px-2.5 py-1.5 font-mono text-xs focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <label className="font-semibold text-[var(--brown-light)]">Shift:</label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as "FULL_DAY" | "MORNING" | "EVENING")}
              className="rounded-lg border border-[var(--gs-border)] bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
            >
              <option value="FULL_DAY">Full Day</option>
              <option value="MORNING">Morning Shift</option>
              <option value="EVENING">Evening Shift</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-500">
          {error}
        </div>
      )}

      {success && (
        <div className="flex shrink-0 items-center gap-2 rounded-xl border border-[var(--gs-primary)]/25 bg-[var(--gs-primary)]/10 p-3 text-xs text-[var(--gs-primary)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {success}
        </div>
      )}

      {/* Compact reconciliation workspace — dense like Stock Master KPIs, not a tall note table */}
      <form
        onSubmit={handleSubmit}
        className="grid min-w-0 shrink-0 grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch"
      >
        <div className="min-w-0 lg:col-span-5">
          <div className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <h4 className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-[var(--brown)]">
              <span>System cash audit</span>
              <Calculator className="h-4 w-4 shrink-0 text-[var(--gs-primary)]" />
            </h4>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text-primary)]">
                Opening Cash in Drawer (₹)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 font-mono text-sm font-semibold focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
              />
              <span className="mt-0.5 block text-[11px] text-[var(--brown-light)]">
                Carried forward from last counter closing
              </span>
            </div>

            <div className="space-y-2 border-t border-[var(--gs-border)] pt-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gs-primary)]/25 bg-[var(--gs-primary)]/10 p-2.5">
                <div className="flex min-w-0 items-center gap-2 text-[var(--brown)]">
                  <ArrowDownLeft className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold">Cash Receipts Inflow</div>
                    <div className="text-[10px] opacity-80">
                      {summary.paymentReceiptsCount} payment(s), {summary.cashSalesCount} counter cash sale(s)
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm font-bold text-[var(--brown)]">
                  + ₹{formatInr(parseFloat(summary.totalCashReceived) || 0)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 p-2.5">
                <div className="flex min-w-0 items-center gap-2 text-amber-600 dark:text-amber-400">
                  <ArrowUpRight className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold">Cash Paid Outflow</div>
                    <div className="text-[10px] opacity-80">
                      {summary.paymentDisbursementsCount} disbursal(s), {summary.cashPurchasesCount} purchase(s)
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm font-bold text-amber-600 dark:text-amber-400">
                  − ₹{formatInr(parseFloat(summary.totalCashPaid) || 0)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gs-primary)]/35 bg-[var(--gs-primary)]/10 p-3">
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-[var(--brown)]">
                  System expected cash
                </span>
                <span className="text-[10px] text-[var(--brown-light)]">
                  (Opening + Inflow − Outflow)
                </span>
              </div>
              <div
                className={`shrink-0 font-mono text-xl font-extrabold ${
                  calculations.expectedNegative ? "text-amber-600 dark:text-amber-400" : "text-[var(--text-primary)]"
                }`}
              >
                ₹{formatInr(calculations.expected)}
              </div>
            </div>

            {calculations.expectedNegative && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Expected is negative because cash paid exceeds opening + receipts. Confirm the opening
                  float and today&apos;s cash payments before closing.
                </span>
              </div>
            )}

            <div className="mt-auto">
              <label className="mb-1 block text-xs font-semibold text-[var(--text-primary)]">
                Closing Remarks / Audit Notes
              </label>
              <textarea
                rows={2}
                placeholder="e.g. End of day balance verified, night deposit deposited into main safe"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
              />
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7">
          <div className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h4 className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--brown)]">
                <Wallet className="h-4 w-4 shrink-0 text-[var(--gs-primary)]" />
                <span className="min-w-0 leading-snug">Physical currency count</span>
              </h4>
              <button
                type="button"
                onClick={() =>
                  setCounts({
                    "500": 0,
                    "200": 0,
                    "100": 0,
                    "50": 0,
                    "20": 0,
                    "10": 0,
                    "5": 0,
                    "2": 0,
                    "1": 0,
                    coins: 0,
                  })
                }
                className="shrink-0 cursor-pointer text-[11px] text-[var(--brown-light)] underline hover:text-[var(--text-primary)]"
              >
                Clear Count
              </button>
            </div>

            {/* Dense denomination grid (same notes as before — shorter than a 10-row table) */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {NOTE_DENOMINATIONS.map((d) => {
                const count = counts[d.toString()] || 0;
                const subtotal = count * d;
                return (
                  <label
                    key={d}
                    className="flex flex-col gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)]/80 p-2 hover:border-[var(--gs-primary)]/40"
                  >
                    <span className="text-[10px] font-semibold text-[var(--brown-light)]">₹{d}</span>
                    <input
                      type="number"
                      min="0"
                      value={count || ""}
                      placeholder="0"
                      onChange={(e) => handleCountChange(d.toString(), e.target.value)}
                      className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                    />
                    <span className="truncate text-right font-mono text-[10px] text-[var(--brown-light)]">
                      ₹{formatInr(subtotal)}
                    </span>
                  </label>
                );
              })}
              <label className="flex flex-col gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-2 sm:col-span-1">
                <span className="text-[10px] font-semibold text-[var(--brown-light)]">Coins</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={counts.coins || ""}
                  placeholder="0.00"
                  onChange={(e) => handleCountChange("coins", e.target.value)}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                />
                <span className="truncate text-right font-mono text-[10px] text-[var(--brown-light)]">
                  ₹{formatInr(counts.coins || 0)}
                </span>
              </label>
            </div>

            <div className="mt-auto space-y-2 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--brown-light)]">Total physical count</span>
                <span className="font-mono text-lg font-bold text-[var(--text-primary)]">
                  ₹{formatInr(calculations.physical)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--brown-light)]">Expected cash in drawer</span>
                <span
                  className={`font-mono ${
                    calculations.expectedNegative
                      ? "font-semibold text-amber-600 dark:text-amber-400"
                      : "text-[var(--brown-light)]"
                  }`}
                >
                  ₹{formatInr(calculations.expected)}
                </span>
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs font-semibold ${
                  calculations.status === "BALANCED"
                    ? "border-[var(--gs-primary)]/25 bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                    : calculations.status === "EXCESS"
                    ? "border-sky-500/20 bg-sky-500/10 text-sky-500"
                    : "border-rose-500/20 bg-rose-500/10 text-rose-500"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {calculations.status === "BALANCED" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span className="whitespace-nowrap">
                    Drawer status: {calculations.status}
                  </span>
                </div>
                <div className="shrink-0 font-mono text-sm font-bold">
                  {calculations.diff >= 0 ? "+" : "−"}₹{formatInr(Math.abs(calculations.diff))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-gold flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
            >
              <Lock className="h-4 w-4 shrink-0" />
              {loading ? "Recording Closing..." : "Confirm & Close Drawer"}
            </button>
          </div>
        </div>
      </form>

      {/* History fills leftover viewport (Stock Master–style register area) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-sm">
        <div className="flex shrink-0 flex-col gap-3 border-b border-[var(--gs-border)] bg-[var(--cream)] px-5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h4 className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--brown)]">
            <History className="h-4 w-4 shrink-0 text-[var(--gs-primary)]" />
            <span className="min-w-0">Previous cash counter closings</span>
          </h4>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
            <DateFilterBar className="min-w-0 shrink" />
            <span className="shrink-0 text-xs text-[var(--brown-light)]">
              {visibleClosings.length} of {closings.length} session(s)
            </span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-auto">
          {historyEmpty ? (
            <div className="m-auto px-4 py-8 text-center text-xs text-[var(--brown-light)]">
              {historyEmpty}
            </div>
          ) : (
            <table className="table-gold w-full text-left text-xs whitespace-nowrap">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>Closing Date</th>
                  <th>Shift</th>
                  <th className="text-right">Opening (₹)</th>
                  <th className="text-right">Inflow (₹)</th>
                  <th className="text-right">Outflow (₹)</th>
                  <th className="text-right">Expected (₹)</th>
                  <th className="text-right">Physical (₹)</th>
                  <th className="text-right">Variance (₹)</th>
                  <th>Status</th>
                  <th>Closed By</th>
                  <th className="text-right">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gs-border)]">
                {visibleClosings.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--cream)]">
                    <td className="px-4 py-3 font-mono font-medium text-[var(--text-primary)]">
                      {c.closingDate}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full border border-[var(--gs-border)] bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                        {c.shift}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[var(--brown-light)]">
                      ₹{formatInr(parseFloat(c.openingBalance) || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-[var(--gs-primary)]">
                      +₹{formatInr(parseFloat(c.totalCashReceived) || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-amber-500">
                      −₹{formatInr(parseFloat(c.totalCashPaid) || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-[var(--text-primary)]">
                      ₹{formatInr(parseFloat(c.expectedBalance) || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[var(--text-primary)]">
                      ₹{formatInr(parseFloat(c.physicalBalance) || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">
                      <span
                        className={
                          parseFloat(c.difference) === 0
                            ? "text-[var(--gs-primary)]"
                            : parseFloat(c.difference) > 0
                            ? "text-sky-500"
                            : "text-rose-500"
                        }
                      >
                        {parseFloat(c.difference) >= 0 ? "+" : "−"}
                        ₹{formatInr(Math.abs(parseFloat(c.difference) || 0))}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          c.status === "BALANCED"
                            ? "border-[var(--gs-primary)]/25 bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                            : c.status === "EXCESS"
                            ? "border-sky-500/20 bg-sky-500/10 text-sky-500"
                            : "border-rose-500/20 bg-rose-500/10 text-rose-500"
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--brown-light)]">
                      {c.closedBy?.name || "System"}
                    </td>
                    <td className="max-w-[12rem] truncate px-4 py-3 text-right text-[var(--brown-light)]">
                      {c.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
