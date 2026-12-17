import { Suspense } from "react";
import { requireUser } from "@/backend/auth/session";
import { getAllMetals } from "@/backend/services/master-service";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import { listDenominations } from "@/backend/services/denomination-service";
import { getLiveRates } from "@/backend/services/rate-service";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "System Settings — Bullion" };

export default async function SettingsPage() {
  const user = await requireUser();

  const [metals, bankAccounts, denominations, denomMetals, liveRates] = await Promise.all([
    getAllMetals(),
    listBankAccounts(true),
    listDenominations(),
    getAllMetals(true),
    getLiveRates(),
  ]);

  const serializedMetals = metals.map((m) => ({
    id: m.id,
    code: m.code,
    name: m.name,
    type: m.type,
    isActive: m.isActive,
    purities: (m.purities || []).map((p: any) => ({
      id: p.id,
      metalId: p.metalId,
      label: p.label,
      fineness: p.fineness.toString(),
      displayInfo: p.displayInfo,
      sortOrder: p.sortOrder,
      isActive: p.isActive,
    })),
  }));

  const serializedBanks = bankAccounts.map((a) => ({
    ...a,
    openingBalance: String(a.openingBalance),
  }));

  const serializedDenominations = denominations.map((d: any) => ({
    id: d.id,
    metalId: d.metalId,
    purityId: d.purityId,
    type: d.type,
    name: d.name,
    weightGrams: d.weightGrams.toString(),
    premiumAmount: d.premiumAmount ? d.premiumAmount.toString() : "0.00",
    isActive: d.isActive,
    metal: d.metal
      ? { id: d.metal.id, name: d.metal.name, code: d.metal.code }
      : null,
    purity: d.purity
      ? {
          id: d.purity.id,
          label: d.purity.label,
          fineness: d.purity.fineness.toString(),
        }
      : null,
  }));

  const serializedDenomMetals = denomMetals.map((m: any) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    purities: m.purities.map((p: any) => ({
      id: p.id,
      label: p.label,
      fineness: p.fineness.toString(),
      isActive: p.isActive,
    })),
  }));

  const serializedRates = liveRates.map((r: any) => ({
    metalId: r.metalId,
    purityId: r.purityId,
    sellRate: r.sellRate.toString(),
    buyRate: r.buyRate.toString(),
  }));

  const deskRates = liveRates.map((r: any) => ({
    id: r.id,
    metalId: r.metalId,
    purityId: r.purityId,
    buyRate: r.buyRate.toString(),
    sellRate: r.sellRate.toString(),
    mcxBenchmarkRate: r.mcxBenchmarkRate ? r.mcxBenchmarkRate.toString() : null,
    usdOunceRate: r.usdOunceRate ? r.usdOunceRate.toString() : null,
    usdInrRate: r.usdInrRate ? r.usdInrRate.toString() : null,
    customsDutyPct: r.customsDutyPct ? r.customsDutyPct.toString() : "15.00",
    gstPct: r.gstPct ? r.gstPct.toString() : "3.00",
    marginPerGram: r.marginPerGram ? r.marginPerGram.toString() : "50.00",
    landedCostPerGram: r.landedCostPerGram ? r.landedCostPerGram.toString() : null,
    isLive: r.isLive,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
    metal: r.metal ? { id: r.metal.id, name: r.metal.name, code: r.metal.code } : null,
    purity: r.purity
      ? { id: r.purity.id, label: r.purity.label, fineness: r.purity.fineness.toString() }
      : null,
    updatedBy: r.updatedBy
      ? { id: r.updatedBy.id, name: r.updatedBy.name, email: r.updatedBy.email }
      : null,
  }));

  const rateMetals = denomMetals.map((m: any) => ({
    id: m.id,
    name: m.name,
    code: m.code,
    purities: (m.purities || []).map((p: any) => ({
      id: p.id,
      label: p.label,
      fineness: p.fineness.toString(),
      isActive: p.isActive,
    })),
  }));

  return (
    <Suspense fallback={<div className="text-sm text-[var(--text-tertiary)]">Loading settings…</div>}>
      <SettingsClient
        userRole={user.role as "ADMIN" | "STAFF"}
        metals={serializedMetals}
        bankAccounts={serializedBanks}
        denominations={serializedDenominations}
        denomMetals={serializedDenomMetals}
        rates={serializedRates}
        deskRates={deskRates}
        rateMetals={rateMetals}
      />
    </Suspense>
  );
}
