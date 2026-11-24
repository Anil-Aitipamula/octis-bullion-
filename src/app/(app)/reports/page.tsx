import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ReportsNav } from "@/components/reports/reports-nav";
import { ReportSummaryCards } from "@/components/reports/report-summary-cards";
import { requireUser } from "@/lib/auth/session";
import { getCurrentStockReport } from "@/lib/services/report-service";
import { Purchase, Sale, fn, col } from "@/lib/db";
import { formatCurrency, formatGrams } from "@/lib/utils/helpers";
import {
  ShoppingCart,
  TrendingDown,
  Package,
  Users,
  UserCheck,
  Scale,
  DollarSign,
  History,
  ArrowRight,
  ShieldAlert,
  FileWarning,
  GitCompare,
  ArrowLeftRight,
} from "lucide-react";

export const metadata = { title: "Reports — Bullion" };

export default async function ReportsHubPage() {
  const user = await requireUser();

  const [stockReport, purchaseRows, saleRows] = await Promise.all([
    getCurrentStockReport(),
    Purchase.findAll({
      attributes: [
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("SUM", col("weightGrams")), "weightGrams"],
      ],
      where: { status: "POSTED" },
      raw: true,
    }),
    Sale.findAll({
      attributes: [
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("SUM", col("weightGrams")), "weightGrams"],
      ],
      where: { status: "POSTED" },
      raw: true,
    }),
  ]);

  const pRow = (purchaseRows?.[0] as any) || {};
  const sRow = (saleRows?.[0] as any) || {};

  const cards = [
    {
      label: "Gold Stock Available",
      value: formatGrams(stockReport.summary.totalGoldGrams.toString()),
      subtitle: "Authoritative physical gold balance",
      icon: <Package className="w-4 h-4" />,
      accent: "#C59A58",
    },
    {
      label: "Silver Stock Available",
      value: formatGrams(stockReport.summary.totalSilverGrams.toString()),
      subtitle: "Authoritative physical silver balance",
      icon: <Package className="w-4 h-4" />,
      accent: "#9CA3AF",
    },
    {
      label: "Total Posted Purchases",
      value: formatCurrency(pRow.totalAmount?.toString() ?? "0"),
      subtitle: `${formatGrams(pRow.weightGrams?.toString() ?? "0")} acquired`,
      icon: <ShoppingCart className="w-4 h-4" />,
      accent: "#22C55E",
    },
    {
      label: "Total Posted Sales",
      value: formatCurrency(sRow.totalAmount?.toString() ?? "0"),
      subtitle: `${formatGrams(sRow.weightGrams?.toString() ?? "0")} sold`,
      icon: <TrendingDown className="w-4 h-4" />,
      accent: "#F59E0B",
    },
  ];

  const reportItems = [
    {
      title: "Purchase Register",
      description:
        "Itemized record of all bullion purchase invoices, rates, payment modes, and supplier information with active vs cancelled reconciliation.",
      href: "/reports/purchases",
      icon: ShoppingCart,
      accent: "#22C55E",
      role: "STAFF",
    },
    {
      title: "Pending Invoices",
      description:
        "Bank purchases and sales explicitly marked as pending invoice, shown as Purchase or Sell.",
      href: "/reports/pending-invoices",
      icon: FileWarning,
      accent: "#D97706",
      role: "STAFF",
    },
    {
      title: "Sales Register",
      description:
        "Comprehensive sales invoice journal with buyers, selling rates, and real-time revenue reconciliation.",
      href: "/reports/sales",
      icon: TrendingDown,
      accent: "#F59E0B",
      role: "STAFF",
    },
    {
      title: "Making Changes",
      description:
        "Parties whose stored making charge differs from their previous sale of the same metal and purity.",
      href: "/reports/making-changes",
      icon: GitCompare,
      accent: "#7A5035",
      role: "STAFF",
    },
    { title: "Making Charges History", description: "Posted sale-line making values, retained as entered without an assumed formula.", href: "/reports/making-history", icon: History, accent: "#7A5035", role: "STAFF" },
    { title: "Repeat Customers", description: "Parties with posted purchase, sale and exchange activity, ordered by frequency.", href: "/reports/repeat-customers", icon: UserCheck, accent: "#8B5CF6", role: "STAFF" },
    {
      title: "Current Stock Report",
      description:
        "Authoritative stock balance breakdown per (Metal × Purity) satisfying: Available = Opening + Purchases - Sales ± Adjustments.",
      href: "/reports/stock",
      icon: Package,
      accent: "#C59A58",
      role: "STAFF",
    },
    {
      title: "Supplier-wise Purchase",
      description:
        "Grouped purchases by supplier detailing purchase count, total weight, acquisition value, and mathematically weighted average rate.",
      href: "/reports/suppliers",
      icon: Users,
      accent: "#3B82F6",
      role: "STAFF",
    },
    {
      title: "Buyer-wise Sales",
      description:
        "Grouped sales by buyer showing transaction volume, total weight sold, sales value, and mathematically weighted average rate.",
      href: "/reports/buyers",
      icon: UserCheck,
      accent: "#8B5CF6",
      role: "STAFF",
    },
    {
      title: "Purchase vs Sales",
      description:
        "Comparative period trade flow report analyzing acquisition vs sales volume, value differences, and net flow per bucket.",
      href: "/reports/purchase-vs-sales",
      icon: Scale,
      accent: "#06B6D4",
      role: "STAFF",
    },
    {
      title: "Bullion Profit Report",
      description:
        "Realized gross profit analysis derived strictly using the Weighted Average Cost Basis methodology across posted transactions.",
      href: "/reports/profit",
      icon: DollarSign,
      accent: "#10B981",
      role: "ADMIN",
    },
    {
      title: "Debit Credit Report",
      description:
        "Party cash debit and credit from posted sales, purchases, and payments, with the same balance as Outstanding Master.",
      href: "/reports/debit-credit",
      icon: ArrowLeftRight,
      accent: "#7A5035",
      role: "STAFF",
    },
    {
      title: "Transaction History",
      description:
        "Complete append-only StockMovement ledger report showing signed movements, audit linkages, and reversal tracking.",
      href: "/reports/transactions",
      icon: History,
      accent: "#EC4899",
      role: "STAFF",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Business Intelligence"
        subtitle="Authoritative transaction registers, inventory reconciliation, counterparty summaries, and profit analytics"
      />

      <ReportsNav />

      {/* KPI Summary Cards */}
      <ReportSummaryCards cards={cards} />

      {/* Reports Directory */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Standard V1 Bullion Reports
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reportItems.map((item) => {
            const Icon = item.icon;
            const isRestricted = item.role === "ADMIN" && user.role !== "ADMIN";

            return (
              <div
                key={item.href}
                className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-primary)] flex flex-col justify-between hover:border-[var(--accent-border)] transition-all group"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center border"
                      style={{
                        background: `${item.accent}15`,
                        borderColor: `${item.accent}30`,
                        color: item.accent,
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    {item.role === "ADMIN" && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20">
                        ADMIN ONLY
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-sm text-[var(--text-primary)] group-hover:text-[#C59A58] transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1.5 line-clamp-3 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-[var(--border-primary)]/40 flex items-center justify-between">
                  {isRestricted ? (
                    <span className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 italic">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                      Requires ADMIN role
                    </span>
                  ) : (
                    <Link
                      href={item.href}
                      className="text-xs font-semibold text-[#C59A58] hover:text-[#E4BE85] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Open Report</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
