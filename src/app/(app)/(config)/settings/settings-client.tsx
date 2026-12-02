"use client";

import { useCallback, useMemo, type ComponentType, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Coins, Landmark, ShieldCheck, TrendingUp } from "lucide-react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import { DesktopModuleTabs, MobileModuleTabs, type ModuleTab } from "@/frontend/components/layout/module-tabs";
import { MastersClient } from "@/app/(app)/(config)/masters/masters-client";
import { BankAccountsClient } from "@/app/(app)/(cash)/bank-accounts/bank-accounts-client";
import { DenominationsClient } from "@/app/(app)/(inventory)/denominations/denominations-client";
import { RatesClient } from "@/app/(app)/(config)/rates/rates-client";

const TAB_IDS = ["masters", "rates", "bank-accounts", "denominations"] as const;
type TabId = (typeof TAB_IDS)[number];
const DEFAULT_TAB: TabId = "masters";

type Props = {
  userRole: "ADMIN" | "STAFF";
  metals: any[];
  bankAccounts: any[];
  denominations: any[];
  denomMetals: any[];
  rates: any[];
  deskRates: any[];
  rateMetals: any[];
};

function normalizeTab(raw: string | null): TabId {
  if (raw && (TAB_IDS as readonly string[]).includes(raw)) return raw as TabId;
  return DEFAULT_TAB;
}

function SettingsSection({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: ComponentType<{ size?: number; className?: string }>;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-6 sm:p-8 shadow-sm">
      <div className="flex flex-col items-center mb-8 pb-4 border-b border-[var(--border-primary)]">
        <div className="p-3 rounded-2xl mb-3 bg-[var(--gs-primary)]/10">
          <Icon size={28} className="text-[var(--gs-primary)]" />
        </div>
        <div className="text-center">
          <h3 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
            {subtitle}
          </p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function SettingsClient({
  userRole,
  metals,
  bankAccounts,
  denominations,
  denomMetals,
  rates,
  deskRates,
  rateMetals,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));

  const tabs: ModuleTab[] = useMemo(
    () => [
      { id: "masters", label: "Masters", icon: ShieldCheck },
      { id: "rates", label: "Rates Desk", icon: TrendingUp },
      { id: "bank-accounts", label: "Bank Accounts", icon: Landmark },
      { id: "denominations", label: "Coins & Bars", icon: Coins },
    ],
    [],
  );

  const setActiveTab = useCallback(
    (id: string) => {
      const next = normalizeTab(id);
      if (next === activeTab) return;
      const url = next === DEFAULT_TAB ? "/settings" : `/settings?tab=${next}`;
      router.push(url, { scroll: false });
    },
    [router, activeTab],
  );

  const admin = userRole === "ADMIN";

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <PageHeader
        title="System Settings"
        subtitle="Masters, rates desk, bank accounts, and the coins & bars catalogue"
      >
        <DesktopModuleTabs tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />
      </PageHeader>

      <MobileModuleTabs tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />

      {activeTab === "masters" && (
        <SettingsSection icon={ShieldCheck} title="Masters" subtitle="Metals & purities">
          <MastersClient initialMetals={metals} userRole={userRole} />
        </SettingsSection>
      )}

      {activeTab === "rates" && (
        <SettingsSection
          icon={TrendingUp}
          title="Rates Desk"
          subtitle="Live rates & landed cost"
        >
          <RatesClient initialRates={deskRates} metals={rateMetals} userRole={userRole} />
        </SettingsSection>
      )}

      {activeTab === "bank-accounts" && (
        <SettingsSection icon={Landmark} title="Bank Accounts" subtitle="Shop bank ledger">
          <BankAccountsClient initialAccounts={bankAccounts} admin={admin} />
        </SettingsSection>
      )}

      {activeTab === "denominations" && (
        <SettingsSection icon={Coins} title="Coins & Bars" subtitle="Catalogue & breakdown">
          <DenominationsClient
            initialDenominations={denominations}
            metals={denomMetals}
            rates={rates}
            userRole={userRole}
          />
        </SettingsSection>
      )}
    </div>
  );
}
