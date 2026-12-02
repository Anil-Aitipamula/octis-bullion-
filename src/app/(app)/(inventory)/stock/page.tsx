import { PageHeader } from "@/frontend/components/layout/page-header";
import { getDetailedStockPositions } from "@/backend/services/stock-service";
import { getAllMetals } from "@/backend/services/master-service";
import { requireUser } from "@/backend/auth/session";
import { StockClient } from "./stock-client";

export const metadata = {
  title: "Stock Master — Bullion",
};

/** Allow slow Supabase round-trips on Hobby/Pro serverless. */
export const maxDuration = 60;

export default async function StockPage() {
  const user = await requireUser();

  try {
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
          title="Stock Master"
          subtitle="Metal and purity buckets. Available weight is the signed total of the stock movements."
        />
        <StockClient
          initialPositions={serializedPositions}
          metals={serializedMetals}
          userRole={user.role}
          variant="master"
        />
      </div>
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const detail =
      error && typeof error === "object" && "parent" in error
        ? String((error as { parent?: { message?: string } }).parent?.message || "")
        : "";
    return (
      <div className="space-y-4 rounded-xl border border-red-500/30 bg-red-500/5 p-6">
        <PageHeader title="Stock Master" subtitle="Could not load stock from the database" />
        <p className="text-sm font-semibold text-red-700 dark:text-red-300">{message}</p>
        {detail ? (
          <pre className="overflow-auto rounded-lg bg-black/40 p-3 text-xs text-red-200">{detail}</pre>
        ) : null}
        <p className="text-xs text-[var(--text-tertiary)]">
          Screenshot this message if it still fails after redeploy.
        </p>
      </div>
    );
  }
}
