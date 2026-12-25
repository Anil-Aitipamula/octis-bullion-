import { Suspense } from "react";
import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { listStockMovements } from "@/backend/services/stock-service";
import { getAllMetals } from "@/backend/services/master-service";
import { requireUser } from "@/backend/auth/session";
import { resolveDateRange, shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { stockBusinessDate } from "@/backend/services/stock-voucher-date";
import { TransactionsClient } from "./transactions-client";

export const metadata = {
  title: "Stock Ledger — Bullion Reports",
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  const { from, to } = resolveDateRange(await searchParams);

  const [movements, metals] = await Promise.all([
    listStockMovements({
      startDate: from ? shopDayStart(from) : undefined,
      endDate: to ? shopDayEnd(to) : undefined,
      limit: from || to ? null : 200,
    }),
    getAllMetals(true),
  ]);

  const serializedMovements = movements.map((m) => ({
    id: m.id,
    movementType: m.movementType,
    weightGrams: m.weightGrams.toString(),
    reference: m.reference,
    createdAt: stockBusinessDate(m).toISOString(),
    metal: m.metal ? { id: m.metal.id, name: m.metal.name, code: m.metal.code } : { id: m.metalId, name: "", code: "" },
    purity: m.purity ? { id: m.purity.id, label: m.purity.label, fineness: m.purity.fineness.toString() } : { id: m.purityId, label: "", fineness: "0" },
    createdBy: m.createdBy ? { id: m.createdBy.id, name: m.createdBy.name, role: m.createdBy.role } : { id: m.createdById, name: "System", role: "STAFF" },
    purchase: m.purchase ? {
      id: m.purchase.id,
      invoiceNumber: m.purchase.invoiceNumber,
      supplierName: m.purchase.supplierName,
      status: m.purchase.status,
    } : null,
    sale: m.sale ? {
      id: m.sale.id,
      invoiceNumber: m.sale.invoiceNumber,
      buyerName: m.sale.buyerName,
      status: m.sale.status,
    } : null,
    exchange: m.exchange ? {
      id: m.exchange.id,
      voucherNumber: m.exchange.voucherNumber,
      partyName: m.exchange.partyName,
      status: m.exchange.status || "POSTED",
    } : null,
    refine: m.refine ? {
      id: m.refine.id,
      voucherNumber: m.refine.voucherNumber,
      partyName: m.refine.partyName,
      status: m.refine.status || "POSTED",
    } : null,
    adjustment: m.adjustment ? {
      id: m.adjustment.id,
      reason: m.adjustment.reason,
      direction: m.adjustment.direction,
      status: m.adjustment.status,
    } : null,
    openingStock: m.openingStock ? {
      id: m.openingStock.id,
      effectiveDate: new Date(m.openingStock.effectiveDate).toISOString(),
    } : null,
  }));

  const serializedMetals = metals.map((m) => ({
    id: m.id,
    name: m.name,
    code: m.code,
  }));

  return (
    <ReportsChrome
      title="Stock Ledger"
      subtitle="Complete operational audit trail of all physical stock movements across the system"
    >
      <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading transactions...</div>}>
        <TransactionsClient
          initialMovements={serializedMovements}
          metals={serializedMetals}
        />
      </Suspense>
    </ReportsChrome>
  );
}
