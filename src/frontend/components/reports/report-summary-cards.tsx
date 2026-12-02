"use client";

import type { LucideIcon } from "lucide-react";
import {
  Package,
  ShoppingCart,
  TrendingDown,
  CheckCircle2,
  Clock,
  Scale,
  Users,
  UserCheck,
  DollarSign,
  History,
  FileWarning,
  GitCompare,
} from "lucide-react";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";

const ICON_MAP: Record<string, LucideIcon> = {
  Package,
  ShoppingCart,
  TrendingDown,
  CheckCircle2,
  Clock,
  Scale,
  Users,
  UserCheck,
  DollarSign,
  History,
  FileWarning,
  GitCompare,
};

export interface SummaryCardItem {
  label: string;
  value: string;
  subtitle?: string;
  /** Client components may pass a Lucide icon component. */
  icon?: LucideIcon;
  /** Server → client safe icon key (e.g. "Package"). */
  iconKey?: string;
  accent?: string;
  tone?: "gold" | "brown" | "warm" | "alert" | "success";
}

interface ReportSummaryCardsProps {
  cards: SummaryCardItem[];
}

function toneFromAccent(accent?: string): SummaryCardItem["tone"] {
  if (!accent) return "gold";
  const a = accent.toLowerCase();
  if (a.includes("ef4444") || a.includes("f59e0b") || a.includes("dc2626")) return "alert";
  if (a.includes("22c55e") || a.includes("16a34a") || a.includes("10b981")) return "success";
  if (a.includes("6b3a2a") || a.includes("8b4513")) return "brown";
  return "gold";
}

function resolveIcon(card: SummaryCardItem): LucideIcon | undefined {
  if (card.icon) return card.icon;
  if (card.iconKey && ICON_MAP[card.iconKey]) return ICON_MAP[card.iconKey];
  return undefined;
}

/** Gold Shop–style KPI strip (GsKpiCard). */
export function ReportSummaryCards({ cards }: ReportSummaryCardsProps) {
  const cols = Math.min(5, Math.max(2, cards.length)) as 2 | 3 | 4 | 5;
  return (
    <GsKpiGrid cols={cols}>
      {cards.map((card, idx) => (
        <GsKpiCard
          key={`${card.label}-${idx}`}
          label={card.label}
          value={card.value}
          sub={card.subtitle}
          icon={resolveIcon(card)}
          tone={card.tone || toneFromAccent(card.accent)}
        />
      ))}
    </GsKpiGrid>
  );
}
