import { PageHeader } from "@/frontend/components/layout/page-header";
import { getDetailedStockPositions } from "@/backend/services/stock-service";
import { getAllMetals } from "@/backend/services/master-service";
import { requireUser } from "@/backend/auth/session";
import { StockClient } from "../stock/stock-client";

export const metadata = {
  title: "Stock Wise Inventory — Bullion",
};

export default async function StockInventoryPage() {
  const user = await requireUser();

  const [positions, metals] = await Promise.all([
    getDetailedStockPositions(),
    getAllMetals(true),
  ]);

  const serializedPositions = positions.map((p) => ({
    metalId: p.metalId,
    metalCode: p.metalCode,
    metalName: p.metalName,
    purityId: p.purityId,
    purityLabel: p.purityLabel,
    fineness: p.fineness.toString(),
    openingWeightGrams: p.openingWeightGrams.toString(),
    purchasedWeightGrams: p.purchasedWeightGrams.toString(),
    soldWeightGrams: p.soldWeightGrams.toString(),
    adjustmentIncreaseGrams: p.adjustmentIncreaseGrams.toString(),
    adjustmentDecreaseGrams: p.adjustmentDecreaseGrams.toString(),
    exchangeReceiptGrams: p.exchangeReceiptGrams.toString(),
    exchangeIssueGrams: p.exchangeIssueGrams.toString(),
    refineInGrams: p.refineInGrams.toString(),
    refineOutGrams: p.refineOutGrams.toString(),
    currentWeightGrams: p.currentWeightGrams.toString(),
    averagePurchaseRate: p.averagePurchaseRate.toString(),
    totalPurchaseValue: p.totalPurchaseValue.toString(),
    averageSellingRate: p.averageSellingRate.toString(),
    totalSalesValue: p.totalSalesValue.toString(),
    hasOpeningStock: p.hasOpeningStock,
    openingStockId: p.openingStockId,
    openingEffectiveDate: p.openingEffectiveDate,
    openingNotes: p.openingNotes,
  }));

  const serializedMetals = metals.map((m) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    purities: (m.purities || []).map((p: { id: string; label: string; fineness: { toString(): string }; isActive: boolean }) => ({
      id: p.id,
      label: p.label,
      fineness: p.fineness.toString(),
      isActive: p.isActive,
    })),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Wise Inventory"
        subtitle="Available weight by metal and purity, from the same stock movements as Stock Master."
      />
      <StockClient
        initialPositions={serializedPositions}
        metals={serializedMetals}
        userRole={user.role}
        variant="inventory"
      />
    </div>
  );
}
