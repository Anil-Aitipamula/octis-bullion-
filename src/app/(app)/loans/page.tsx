import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { Counterparty } from "@/lib/db";
import { listLoanHistory, listLoans } from "@/lib/services/loan-service";
import { LoansClient } from "./loans-client";

export const metadata = { title: "Loans — Bullion" };

export default async function Loans() {
  await requireUser();
  const [rows, parties] = await Promise.all([
    listLoans(),
    Counterparty.findAll({ where: { isActive: true }, attributes: ["id", "name"], order: [["name", "ASC"]] }),
  ]);
  const history = (await Promise.all(rows.map(async (row) => ({ id: row.id, events: await listLoanHistory(row.id) }))))
    .reduce<Record<string, Array<{ id: string; previousStage: string | null; newStage: string; actionDetail: string | null; createdAt: string }>>>((acc, item) => {
      acc[item.id] = item.events.map((event) => ({ id: event.id, previousStage: event.previousStage, newStage: event.newStage, actionDetail: event.actionDetail, createdAt: new Date(event.createdAt).toISOString() }));
      return acc;
    }, {});
  return (
    <div className="space-y-5">
      <PageHeader title="Loan Issue" subtitle="Collateral record, return, transfer, and follow-up. Interest is not calculated." />
      <LoansClient
        parties={parties.map((party) => ({ id: party.id, name: party.name }))}
        rows={rows.map((row) => ({
          id: row.id,
          loanNumber: row.loanNumber,
          date: new Date(row.date).toISOString(),
          partyName: row.partyName,
          itemDescription: row.itemDescription,
          grossWeight: row.grossWeight == null ? null : String(row.grossWeight),
          loanAmount: row.loanAmount == null ? null : String(row.loanAmount),
          pawnNumber: row.pawnNumber,
          nominee: row.nominee,
          stage: row.stage,
          status: row.status,
          interestNote: row.interestNote,
          followUpNote: row.followUpNote,
          history: history[row.id] || [],
        }))}
      />
    </div>
  );
}
