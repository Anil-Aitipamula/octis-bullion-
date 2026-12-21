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

  let loadError: { message: string; detail: string } | null = null;
  let serializedPositions: Array<{
    metalId: string;
    metalCode: string;
    metalName: string;
    purityId: string;
    purityLabel: string;
    fineness: string;
    openingWeightGrams: string;
    purchasedWeightGrams: string;
    soldWeightGrams: string;
    adjustmentIncreaseGrams: string;
    adjustmentDecreaseGrams: string;
    exchangeReceiptGrams: string;
    exchangeIssueGrams: string;
    refineInGrams: string;
    refineOutGrams: string;
    currentWeightGrams: string;
    averagePurchaseRate: string;
    totalPurchaseValue: string;
    averageSellingRate: string;
    totalSalesValue: string;
    hasOpeningStock: boolean;
    openingStockId: string | null;
    openingEffectiveDate: string | null;
    openingNotes: string | null;
  }> = [];
  let serializedMetals: Array<{
    id: string;
    name: string;
    code: string;
    purities: Array<{ id: string; label: string; fineness: string; isActive: boolean }>;
  }> = [];

  try {
    const [positions, metals] = await Promise.all([
      getDetailedStockPositions(),
      getAllMetals(true),
    ]);

    serializedPositions = positions.map((p) => ({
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

    serializedMetals = metals.map((m) => ({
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
  } catch (error) {
    loadError = {
      message: error instanceof Error ? error.message : String(error),
      detail:
        error && typeof error === "object" && "parent" in error
          ? String((error as { parent?: { message?: string } }).parent?.message || "")
          : "",
    };
  }

  if (loadError) {
    return (
      <div className="space-y-4 rounded-xl border border-red-500/30 bg-red-500/5 p-6">
        <PageHeader title="Stock Master" subtitle="Could not load stock from the database" />
        <p className="text-sm font-semibold text-red-700 dark:text-red-300">{loadError.message}</p>
        {loadError.detail ? (
          <pre className="overflow-auto rounded-lg bg-black/40 p-3 text-xs text-red-200">{loadError.detail}</pre>
        ) : null}
        <p className="text-xs text-[var(--text-tertiary)]">
          Screenshot this message if it still fails after redeploy.
        </p>
      </div>
    );
  }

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
}
