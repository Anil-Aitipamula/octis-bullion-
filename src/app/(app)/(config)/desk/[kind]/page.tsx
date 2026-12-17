import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { Counterparty, Metal, Purity, Sale } from "@/backend/db";
import { DESK_KINDS, KIND_STATUSES, listOperationalRecords, type DeskKind } from "@/backend/services/operational-record-service";
import { DeskClient } from "./desk-client";

export default async function DeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{
    q?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const user = await requireUser();
  const { kind } = await params;
  const query = await searchParams;
  if (!(kind in DESK_KINDS)) notFound();
  const dateFrom = query.dateFrom || query.from || "";
  const dateTo = query.dateTo || query.to || "";
  const [rows, parties, metals, sales] = await Promise.all([
    listOperationalRecords(kind, { q: query.q, status: query.status, dateFrom, dateTo }),
    Counterparty.findAll({ where: { isActive: true }, attributes: ["id", "name"], order: [["name", "ASC"]] }),
    Metal.findAll({ where: { isActive: true }, include: [{ model: Purity, as: "purities", where: { isActive: true }, required: false }], order: [["name", "ASC"]] }),
    kind === "order" ? Sale.findAll({ where: { status: "POSTED" }, attributes: ["id", "invoiceNumber", "counterpartyId", "weightGrams"], order: [["date", "DESC"]], limit: 40 }) : Promise.resolve([]),
  ]);
  const notes: Record<string, string> = {
    estimate: "Saving an estimate does not post stock or money. Convert creates one draft sale and keeps this estimate.",
    order: "Saving an order does not post stock or money. Fulfilment uses a sale that is already posted.",
    scm: "The shop has not defined SCM. This register stores the note you enter and does not post stock or money.",
    attendance: "Attendance is a staff note. It does not calculate pay.",
    message: "This stores a message for the shop. It does not send anything.",
    urd: "Party and compliance details are stored as entered. No tax return is filed from this screen.",
  };
  return (
    <div className="space-y-4">
      <PageHeader title={DESK_KINDS[kind as DeskKind]} subtitle={notes[kind] || "Operational register. Saving or editing does not post stock or party outstanding."} />
      <Suspense fallback={<div className="p-4 text-center text-xs text-muted-foreground">Loading desk...</div>}>
        <DeskClient
          kind={kind}
          role={user.role}
          filters={{ q: query.q || "", status: query.status || "", dateFrom, dateTo }}
          statuses={KIND_STATUSES[kind as DeskKind]}
          parties={parties.map((party) => ({ id: party.id, name: party.name }))}
          metals={metals.map((metal) => ({ id: metal.id, name: metal.name, purities: (metal.purities || []).map((purity) => ({ id: purity.id, name: purity.label })) }))}
          sales={sales.map((sale) => ({ id: sale.id, invoiceNumber: sale.invoiceNumber, counterpartyId: sale.counterpartyId, weightGrams: String(sale.weightGrams) }))}
          rows={rows.map((row) => ({
            id: row.id, recordNumber: row.recordNumber, date: new Date(row.date).toISOString(),
            partyName: row.partyName, counterpartyId: row.counterpartyId, title: row.title, detail: row.detail,
            weight: row.weight == null ? null : String(row.weight), amount: row.amount == null ? null : String(row.amount),
            dueDate: row.dueDate, status: row.status, metalId: row.metalId, purityId: row.purityId,
            ratePerGram: row.ratePerGram == null ? null : String(row.ratePerGram),
            fulfilledWeight: row.fulfilledWeight == null ? null : String(row.fulfilledWeight), linkedSaleId: row.linkedSaleId,
          }))}
        />
      </Suspense>
    </div>
  );
}
