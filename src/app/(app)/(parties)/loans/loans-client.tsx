"use client";

import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createLoanAction, updateLoanStageAction } from "@/backend/actions/loan-actions";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopDayKey } from "@/shared/utils/dates";

export interface LoanRow {
  id: string;
  loanNumber: string;
  date: string;
  partyName: string;
  itemDescription: string | null;
  grossWeight: string | null;
  loanAmount: string | null;
  pawnNumber: string | null;
  nominee: string | null;
  stage: string | null;
  status: string;
  interestNote: string | null;
  followUpNote: string | null;
  history: Array<{ id: string; previousStage: string | null; newStage: string; actionDetail: string | null; createdAt: string }>;
}

export function LoansClient({ parties, rows }: { parties: Array<{ id: string; name: string }>; rows: LoanRow[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [followUp, setFollowUp] = useState("");
  const { dateFrom, dateTo } = useUrlDateRange();
  const visible = useMemo(
    () => rows.filter((row) => inDateRange(row.date, dateFrom, dateTo)),
    [rows, dateFrom, dateTo]
  );

  async function onSubmit(formData: FormData) {
    setError("");
    const result = await createLoanAction({
      counterpartyId: String(formData.get("counterpartyId") || ""),
      date: String(formData.get("date") || ""),
      loanType: String(formData.get("loanType") || ""),
      itemDescription: String(formData.get("itemDescription") || ""),
      grossWeight: String(formData.get("grossWeight") || ""),
      loanAmount: String(formData.get("loanAmount") || ""),
      pawnNumber: String(formData.get("pawnNumber") || ""),
      bookNumber: String(formData.get("bookNumber") || ""),
      village: String(formData.get("village") || ""),
      nominee: String(formData.get("nominee") || ""),
      nomineeRelation: String(formData.get("nomineeRelation") || ""),
      paymentMode: String(formData.get("paymentMode") || ""),
      interestNote: String(formData.get("interestNote") || ""),
      reference: String(formData.get("reference") || ""),
    });
    if (!result.success) setError(result.error || "Save failed");
    else router.refresh();
  }

  return (
    <div className="space-y-5">
      <form action={onSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 rounded-xl border border-[var(--border-primary)] p-3">
        <select name="counterpartyId" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" required>
          <option value="">Party</option>
          {parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
        </select>
        <input name="date" type="date" required className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="loanType" placeholder="Loan type" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="itemDescription" placeholder="Item" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="grossWeight" placeholder="Weight" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
        <input name="loanAmount" placeholder="Amount" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono" />
        <input name="pawnNumber" placeholder="Pawn number" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="bookNumber" placeholder="Book number" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="village" placeholder="Village" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="nominee" placeholder="Nominee" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="nomineeRelation" placeholder="Relation" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="paymentMode" placeholder="Payment mode" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <input name="interestNote" placeholder="Interest note, stored as entered" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs sm:col-span-2" />
        <input name="reference" placeholder="Reference" className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <button className="rounded-lg border border-[var(--border-primary)] px-3 py-2 text-xs font-bold">Save</button>
      </form>
      <p className="text-[11px] text-[var(--text-muted)]">Interest is stored as a note. It is not calculated and it does not post to outstanding.</p>
      <DateFilterBar />
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div id="loan-print" className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
        <table className="w-full text-xs">
          <thead><tr><th className="p-2 text-left">Loan</th><th>Date</th><th>Party</th><th>Pawn</th><th>Item</th><th>Weight</th><th>Amount</th><th>Nominee</th><th>Stage</th><th></th></tr></thead>
          <tbody>
            {visible.map((row) => (
              <Fragment key={row.id}><tr className="border-t border-[var(--border-primary)]">
                <td className="p-2 font-mono">{row.loanNumber}</td>
                <td>{shopDayKey(row.date)}</td>
                <td>{row.partyName}</td>
                <td>{row.pawnNumber || "—"}</td>
                <td>{row.itemDescription || "—"}</td>
                <td className="font-mono">{row.grossWeight || "—"}</td>
                <td className="font-mono">{row.loanAmount || "—"}</td>
                <td>{row.nominee || "—"}</td>
                <td>{row.status === "CANCELLED" ? "CANCELLED" : row.stage || "OPEN"}</td>
                <td className="space-x-2 whitespace-nowrap p-2">
                  {row.status === "OPEN" && (
                    <>
                      <button type="button" className="font-semibold" onClick={() => updateLoanStageAction(row.id, "RETURNED").then(() => router.refresh())}>Return</button>
                      <button type="button" className="font-semibold" onClick={() => updateLoanStageAction(row.id, "TRANSFERRED").then(() => router.refresh())}>Transfer</button>
                      <button type="button" className="font-semibold" onClick={() => updateLoanStageAction(row.id, "FOLLOW_UP", followUp).then(() => router.refresh())}>Follow up</button>
                    </>
                  )}
                </td>
              </tr>
              {row.history.length > 0 && (
                <tr key={`${row.id}-history`} className="border-t border-[var(--border-primary)]">
                  <td className="p-2 text-[11px] text-[var(--text-muted)]" colSpan={10}>
                    {row.history.map((event) => `${event.createdAt.slice(0, 16)} ${event.previousStage || "—"} → ${event.newStage}${event.actionDetail ? ` (${event.actionDetail})` : ""}`).join(" · ")}
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <input value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Follow-up note applied to the next follow-up" className="flex-1 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs" />
        <button type="button" className="rounded-lg border border-[var(--border-primary)] px-3 py-2 text-xs font-bold" onClick={() => window.print()}>Print</button>
      </div>
    </div>
  );
}
