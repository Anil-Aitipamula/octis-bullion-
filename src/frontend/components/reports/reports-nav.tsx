"use client";

import { useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  BookOpen,
  CreditCard,
  DollarSign,
  FileWarning,
  GitCompare,
  History,
  Package,
  Scale,
  ScrollText,
  ShoppingCart,
  TrendingDown,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Weight,
} from "lucide-react";
import {
  DesktopModuleTabs,
  MobileModuleTabs,
  type ModuleTab,
} from "@/frontend/components/layout/module-tabs";

/** Gold Shop Financials-style groups: related reports under one icon tab. */
const REPORT_MODULES: ModuleTab[] = [
  {
    id: "overview",
    label: "Overview",
    icon: BarChart3,
    href: "/reports",
  },
  {
    id: "sales",
    label: "Sales",
    icon: TrendingDown,
    reports: [
      { id: "sales-register", label: "Sales Register", icon: TrendingDown, href: "/reports/sales" },
      { id: "buyer-wise", label: "Buyer-wise Sales", icon: UserCheck, href: "/reports/buyers" },
      { id: "profit", label: "Bullion Profit", icon: DollarSign, href: "/reports/profit" },
      {
        id: "repeat-customers",
        label: "Repeat Customers",
        icon: Users,
        href: "/reports/repeat-customers",
      },
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    icon: ShoppingCart,
    reports: [
      {
        id: "purchase-register",
        label: "Purchase Register",
        icon: ShoppingCart,
        href: "/reports/purchases",
      },
      {
        id: "supplier-wise",
        label: "Supplier-wise Purchase",
        icon: Truck,
        href: "/reports/suppliers",
      },
      {
        id: "pending-invoices",
        label: "Pending Invoices",
        icon: FileWarning,
        href: "/reports/pending-invoices",
      },
      {
        id: "purchase-vs-sales",
        label: "Purchase vs Sales",
        icon: Scale,
        href: "/reports/purchase-vs-sales",
      },
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    icon: Package,
    reports: [
      { id: "current-stock", label: "Current Stock", icon: Package, href: "/reports/stock" },
      {
        id: "exchange-report",
        label: "Exchange Report",
        icon: ArrowLeftRight,
        href: "/reports/exchange",
      },
      {
        id: "making-changes",
        label: "Making Changes",
        icon: GitCompare,
        href: "/reports/making-changes",
      },
      {
        id: "making-history",
        label: "Making Charges History",
        icon: History,
        href: "/reports/making-history",
      },
      {
        id: "transaction-history",
        label: "Transaction History",
        icon: History,
        href: "/reports/transactions",
      },
      { id: "stock-ledger", label: "Stock Ledger", icon: ScrollText, href: "/transactions" },
    ],
  },
  {
    id: "accounting",
    label: "Accounting",
    icon: BookOpen,
    reports: [
      { id: "daybook", label: "Daybook", icon: BookOpen, href: "/daybook" },
      {
        id: "cash-ledger",
        label: "Cash Ledger",
        icon: Banknote,
        href: "/reports/cash-ledger",
      },
      {
        id: "bank-ledger",
        label: "Bank Ledger",
        icon: CreditCard,
        href: "/reports/bank-ledger",
      },
      {
        id: "metal-ledger",
        label: "Metal Ledger",
        icon: Weight,
        href: "/reports/metal-ledger",
      },
      {
        id: "debit-credit",
        label: "Debit Credit",
        icon: Wallet,
        href: "/reports/debit-credit",
      },
    ],
  },
];

function matchPath(pathname: string, href: string) {
  if (href === "/reports") return pathname === "/reports";
  if (href === "/transactions") {
    return pathname === "/transactions" || pathname.startsWith("/transactions/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function resolveActive(pathname: string) {
  for (const mod of REPORT_MODULES) {
    if (mod.href && matchPath(pathname, mod.href)) {
      return { moduleId: mod.id, reportId: mod.id };
    }
    for (const report of mod.reports || []) {
      if (report.href && matchPath(pathname, report.href)) {
        return { moduleId: mod.id, reportId: report.id };
      }
    }
  }
  return { moduleId: "overview", reportId: "overview" };
}

function hrefFor(moduleId: string, reportId?: string) {
  const mod = REPORT_MODULES.find((m) => m.id === moduleId);
  if (!mod) return "/reports";
  if (reportId && mod.reports?.length) {
    const report = mod.reports.find((r) => r.id === reportId);
    if (report?.href) return report.href;
    return mod.reports[0]?.href || "/reports";
  }
  if (mod.href) return mod.href;
  return mod.reports?.[0]?.href || "/reports";
}

/** Gold Shop Financials icon nav — related reports under one tab. */
export function ReportsNav({
  variant = "full",
}: {
  variant?: "full" | "desktop" | "mobile";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { moduleId, reportId } = useMemo(() => resolveActive(pathname), [pathname]);

  const desktop = (
    <DesktopModuleTabs
      tabs={REPORT_MODULES}
      activeTab={moduleId}
      activeSubTab={reportId}
      onTabChange={(id) => router.push(hrefFor(id))}
      onSubTabChange={(mod, sub) => router.push(hrefFor(mod, sub))}
    />
  );

  const mobile = (
    <MobileModuleTabs
      tabs={REPORT_MODULES}
      activeTab={moduleId}
      activeSubTab={reportId}
      onTabChange={(id) => router.push(hrefFor(id))}
      onSubTabChange={(mod, sub) => router.push(hrefFor(mod, sub))}
    />
  );

  if (variant === "desktop") return desktop;
  if (variant === "mobile") return mobile;

  return (
    <div className="space-y-3">
      <div className="hidden justify-end md:flex">{desktop}</div>
      {mobile}
    </div>
  );
}
