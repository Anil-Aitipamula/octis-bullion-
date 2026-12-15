"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Scissors, Wallet } from "lucide-react";
import { setLedgerOpeningAction } from "@/backend/actions/payment-actions";
import { createPartyWriteOffAction } from "@/backend/actions/writeoff-actions";
import type { PartyWriteOffBook } from "@/backend/db/models/PartyWriteOff";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";
import { shopDayKey } from "@/shared/utils/dates";

type LedgerLine = {
  id: string;
  date: string | Date;
  type: string;
  typeLabel?: string;
  reference: string;
  amount: string | number;
  status: string;
  metal?: string | null;
  weightGrams?: string | null;
  ratePerGram?: string | null;
  cashAmount?: string | null;
  bankAmount?: string | null;
  mode?: string | null;
};

type Outstanding = {
  counterparty: { id: string; name: string; type: string; phone?: string | null };
  totalPurchasesAmount: string | number;
  totalSalesAmount: string | number;
  totalPaymentsMade: string | number;
  totalPaymentsReceived: string | number;
  supplierPayableOutstanding: string | number;
  customerReceivableOutstanding: string | number;
  netOutstanding: string | number;
  storeCreditBalance?: string | number;
  vendorCreditBalance?: string | number;
  recentTransactions: LedgerLine[];
};

export function PartyLedgerDetail({
  party,
  outstanding,
  mode,
  isAdmin,
}: {
  party: {
    id: string;
    name: string;
    phone?: string | null;
    type: string;
    vendorType?: string | null;
    openingDebit?: string | null;
    openingCredit?: string | null;
    openingBalanceDate?: string | null;
  };
  outstanding: Outstanding;
  mode: "customer" | "party";
  isAdmin: boolean;
}) {
  const backHref = mode === "customer" ? "/customers" : "/parties";
  const isOwnerPartner =
    String(party.vendorType || "").toUpperCase() === "OWNER" ||
    String(party.vendorType || "").toUpperCase() === "PARTNER";
  const collectHref =
    mode === "customer"
      ? `/payments?receive=1&party=${party.id}`
      : `/payments?pay=1&party=${party.id}`;
  const actionLabel = mode === "customer" ? "Collect due" : "Pay vendor";
  const capitalHref = `/payments`;

  const openingDebit = Number(party.openingDebit || 0);
  const openingCredit = Number(party.openingCredit || 0);
  const defaultSide: "debit" | "credit" =
    mode === "customer"
      ? "debit"
      : openingCredit >= openingDebit
        ? "credit"
        : "debit";
  const [openingAmount, setOpeningAmount] = useState(
    String(Math.max(openingDebit, openingCredit) || "0"),
  );
  const [openingSide, setOpeningSide] = useState<"debit" | "credit">(defaultSide);
  const [asOfDate, setAsOfDate] = useState(
    shopDayKey(party.openingBalanceDate || ""),
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const receivableAvail = Math.max(0, Number(outstanding.customerReceivableOutstanding || 0));
  const payableAvail = Math.max(0, Number(outstanding.supplierPayableOutstanding || 0));
  const storeCreditAvail = Math.max(0, Number(outstanding.storeCreditBalance || 0));
  const vendorCreditAvail = Math.max(0, Number(outstanding.vendorCreditBalance || 0));

  const defaultWriteOffBook: PartyWriteOffBook =
    receivableAvail > 0
      ? "RECEIVABLE"
      : payableAvail > 0
        ? "PAYABLE"
        : storeCreditAvail > 0
          ? "STORE_CREDIT"
          : "VENDOR_CREDIT";

  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [writeOffBook, setWriteOffBook] = useState<PartyWriteOffBook>(defaultWriteOffBook);
  const [writeOffAmount, setWriteOffAmount] = useState("");
  const [writeOffReason, setWriteOffReason] = useState("");
  const [writeOffErr, setWriteOffErr] = useState<string | null>(null);

  const selectedBookMax =
    writeOffBook === "RECEIVABLE"
      ? receivableAvail
      : writeOffBook === "PAYABLE"
        ? payableAvail
        : writeOffBook === "STORE_CREDIT"
          ? storeCreditAvail
          : vendorCreditAvail;

  const canWriteOffAny =
    receivableAvail > 0 || payableAvail > 0 || storeCreditAvail > 0 || vendorCreditAvail > 0;

  function submitWriteOff() {
    setWriteOffErr(null);
    start(async () => {
      const res = await createPartyWriteOffAction({
        counterpartyId: party.id,
        book: writeOffBook,
        amount: writeOffAmount,
        reason: writeOffReason || undefined,
      });
      if (!res.success) {
        setWriteOffErr(res.error || "Could not record write-off");
        return;
      }
      setWriteOffOpen(false);
      setWriteOffAmount("");
      setWriteOffReason("");
      location.reload();
    });
  }

  const lines = useMemo(() => {
    const rows = [...(outstanding.recentTransactions || [])];
    rows.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
    return rows;
  }, [outstanding.recentTransactions]);

  const net = Number(outstanding.netOutstanding || 0);

  function saveOpening() {
    setMsg(null);
    setErr(null);
    start(async () => {
      const res = await setLedgerOpeningAction({
        ledger: "party",
        counterpartyId: party.id,
        amount: openingAmount,
        side: openingSide,
        asOfDate: asOfDate || null,
      });
      if (!res.success) {
        setErr(res.error || "Could not save opening");
        return;
      }
      setMsg("Opening balance saved");
      location.reload();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brown)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to {mode === "customer" ? "Customers" : "Parties"}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link
            href={collectHref}
            className="btn-gold inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
          >
            <Wallet className="h-4 w-4" />
            {actionLabel}
          </Link>
          {canWriteOffAny && (
            <button
              type="button"
              onClick={() => {
                setWriteOffBook(defaultWriteOffBook);
                const cap =
                  defaultWriteOffBook === "RECEIVABLE"
                    ? receivableAvail
                    : defaultWriteOffBook === "PAYABLE"
                      ? payableAvail
                      : defaultWriteOffBook === "STORE_CREDIT"
                        ? storeCreditAvail
                        : vendorCreditAvail;
                setWriteOffAmount(cap > 0 ? cap.toFixed(2) : "");
                setWriteOffErr(null);
                setWriteOffOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2 text-sm font-semibold text-[var(--brown)] hover:bg-[var(--cream-dark)]"
            >
              <Scissors className="h-4 w-4" />
              Write-off
            </button>
          )}
          {isOwnerPartner && (
            <Link
              href={capitalHref}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2 text-sm font-semibold text-[var(--brown)]"
            >
              Capital / Drawing
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--brown)]">{party.name}</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {party.phone || "No phone"} · {party.type}
              {party.vendorType ? ` · ${party.vendorType}` : ""}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              Net outstanding
            </div>
            <div className={`font-mono text-xl font-extrabold ${net >= 0 ? "text-emerald-700" : "text-amber-700"}`}>
              {formatCurrency(String(outstanding.netOutstanding))}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {net >= 0 ? "Receivable (BAKI)" : "Payable (JAMA)"}
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-4">
          {[
            ["Sales", outstanding.totalSalesAmount],
            ["Receipts", outstanding.totalPaymentsReceived],
            ["Purchases", outstanding.totalPurchasesAmount],
            ["Payments", outstanding.totalPaymentsMade],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">{label}</div>
              <div className="font-mono text-sm font-semibold">{formatCurrency(String(value))}</div>
            </div>
          ))}
        </div>
        {(Number(outstanding.storeCreditBalance || 0) > 0 || Number(outstanding.vendorCreditBalance || 0) > 0) && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {Number(outstanding.storeCreditBalance || 0) > 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-emerald-800">
                  Customer Store Credit Available
                </div>
                <div className="font-mono text-sm font-bold text-emerald-900">
                  {formatCurrency(String(outstanding.storeCreditBalance))}
                </div>
              </div>
            )}
            {Number(outstanding.vendorCreditBalance || 0) > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-amber-800">
                  Vendor Credit / Advance Available
                </div>
                <div className="font-mono text-sm font-bold text-amber-900">
                  {formatCurrency(String(outstanding.vendorCreditBalance))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {writeOffOpen && (
        <div className="rounded-xl border border-[#e8c990] bg-[#fdf8f0] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--brown)]">Write-off Balance</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Waive small or unnecessary due or credit balance without moving cash/bank.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWriteOffOpen(false)}
              className="text-xs font-semibold text-[var(--text-muted)] hover:underline"
            >
              Close
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <label className="text-xs">
              Balance to write off
              <select
                className="input-gold mt-1 w-full"
                value={writeOffBook}
                onChange={(e) => {
                  const next = e.target.value as PartyWriteOffBook;
                  setWriteOffBook(next);
                  const cap =
                    next === "RECEIVABLE"
                      ? receivableAvail
                      : next === "PAYABLE"
                        ? payableAvail
                        : next === "STORE_CREDIT"
                          ? storeCreditAvail
                          : vendorCreditAvail;
                  setWriteOffAmount(cap > 0 ? cap.toFixed(2) : "");
                }}
              >
                {receivableAvail > 0 && (
                  <option value="RECEIVABLE">
                    Customer Due ({formatCurrency(receivableAvail.toFixed(2))})
                  </option>
                )}
                {payableAvail > 0 && (
                  <option value="PAYABLE">
                    Vendor Payable ({formatCurrency(payableAvail.toFixed(2))})
                  </option>
                )}
                {storeCreditAvail > 0 && (
                  <option value="STORE_CREDIT">
                    Store Credit ({formatCurrency(storeCreditAvail.toFixed(2))})
                  </option>
                )}
                {vendorCreditAvail > 0 && (
                  <option value="VENDOR_CREDIT">
                    Vendor Credit ({formatCurrency(vendorCreditAvail.toFixed(2))})
                  </option>
                )}
              </select>
            </label>
            <label className="text-xs">
              Amount (₹ · max {formatCurrency(selectedBookMax.toFixed(2))})
              <input
                type="text"
                inputMode="decimal"
                className="input-gold mt-1 w-full font-mono"
                value={writeOffAmount}
                onChange={(e) => setWriteOffAmount(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="text-xs">
              Reason / Note
              <input
                type="text"
                className="input-gold mt-1 w-full"
                value={writeOffReason}
                onChange={(e) => setWriteOffReason(e.target.value)}
                placeholder="e.g. Round-off / waived"
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending || selectedBookMax <= 0}
                onClick={submitWriteOff}
                className="btn-gold w-full rounded-lg px-3 py-2 text-sm disabled:opacity-50"
              >
                {pending ? "Saving…" : "Apply Write-off"}
              </button>
            </div>
          </div>
          {writeOffErr && <p className="mt-2 text-xs text-red-600">{writeOffErr}</p>}
        </div>
      )}

      {isAdmin && (
        <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
          <h3 className="text-sm font-bold text-[var(--brown)]">Fix opening balance</h3>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Sets the ledger opening used in outstanding and party history.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <label className="text-xs">
              Amount
              <input
                className="input-gold mt-1 w-full font-mono"
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value)}
              />
            </label>
            <label className="text-xs">
              Side
              <select
                className="input-gold mt-1 w-full"
                value={openingSide}
                onChange={(e) => setOpeningSide(e.target.value as "debit" | "credit")}
              >
                <option value="debit">Debit (they owe)</option>
                <option value="credit">Credit (we owe)</option>
              </select>
            </label>
            <label className="text-xs">
              As of
              <input
                type="date"
                className="input-gold mt-1 w-full"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending}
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

      <div className="overflow-hidden rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-sm font-bold text-[var(--brown)]">Ledger</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-left">Reference</th>
                <th className="px-3 py-2 text-left">Metal</th>
                <th className="px-3 py-2 text-right">Weight</th>
                <th className="px-3 py-2 text-right">Rate/g</th>
                <th className="px-3 py-2 text-left">Mode</th>
                <th className="px-3 py-2 text-right">Cash</th>
                <th className="px-3 py-2 text-right">Bank</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-8 text-center text-[var(--text-muted)]">
                    No posted transactions yet.
                  </td>
                </tr>
              ) : (
                lines.map((line) => {
                  const displayType =
                    line.typeLabel ||
                    (line.type === "OPENING"
                      ? "Opening Balance"
                      : line.type === "CAPITAL_IN"
                        ? "Capital Introduction"
                        : line.type === "CAPITAL_OUT"
                          ? "Drawing"
                          : line.type === "WRITE_OFF"
                            ? "Write-off"
                            : line.type.replace(/_/g, " "));
                  return (
                  <tr key={line.id} className="border-t border-[var(--border-primary)]">
                    <td className="px-3 py-2 font-mono whitespace-nowrap">
                      {line.type === "OPENING" && String(line.date).startsWith("1970")
                        ? "—"
                        : formatDate(line.date)}
                    </td>
                    <td className="px-3 py-2">
                      {line.type === "OPENING" ? (
                        <span className="rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                          OPENING
                        </span>
                      ) : (
                        displayType
                      )}
                    </td>
                    <td className="px-3 py-2 font-medium">{line.reference}</td>
                    <td className="whitespace-nowrap px-3 py-2">{line.metal || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {line.weightGrams ? formatGrams(line.weightGrams) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {line.ratePerGram && Number(line.ratePerGram) > 0
                        ? formatCurrency(line.ratePerGram)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{line.mode || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {line.cashAmount ? formatCurrency(line.cashAmount) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {line.bankAmount ? formatCurrency(line.bankAmount) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {formatCurrency(String(line.amount))}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
