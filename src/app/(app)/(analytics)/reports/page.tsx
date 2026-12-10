import Link from "next/link";
import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportSummaryCards } from "@/frontend/components/reports/report-summary-cards";
import { requireUser } from "@/backend/auth/session";
import { getStockBalancesInOneRead } from "@/backend/services/stock-service";
import { Purchase, Sale, fn, col } from "@/backend/db";
import { formatCurrency, formatGrams } from "@/shared/utils/helpers";
import Decimal from "decimal.js";

export const maxDuration = 60;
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
  ArrowLeftRight,
  ShieldAlert,
  FileWarning,
  GitCompare,
  BookOpen,
  ScrollText,
  Banknote,
  CreditCard,
  Weight,
} from "lucide-react";

export const metadata = { title: "Reports — Bullion" };

export default async function ReportsHubPage() {
  const user = await requireUser();

  const [stockRows, purchaseRows, saleRows] = await Promise.all([
    getStockBalancesInOneRead(),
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

  let goldGrams = new Decimal(0);
  let silverGrams = new Decimal(0);
  for (const row of stockRows) {
    if (row.metalCode === "GOLD") goldGrams = goldGrams.plus(row.currentWeightGrams);
    if (row.metalCode === "SILVER") silverGrams = silverGrams.plus(row.currentWeightGrams);
  }

  const pRow = (purchaseRows?.[0] as any) || {};
  const sRow = (saleRows?.[0] as any) || {};

  const cards = [
    {
      label: "Gold Stock Available",
      value: formatGrams(String(goldGrams)),
      subtitle: "Authoritative physical gold balance",
      iconKey: "Package",
      tone: "gold" as const,
    },
    {
      label: "Silver Stock Available",
      value: formatGrams(String(silverGrams)),
      subtitle: "Authoritative physical silver balance",
      iconKey: "Package",
      tone: "warm" as const,
    },
    {
      label: "Total Posted Purchases",
      value: formatCurrency(String(pRow.totalAmount ?? 0)),
      subtitle: `${formatGrams(String(pRow.weightGrams ?? 0))} acquired`,
      iconKey: "ShoppingCart",
      tone: "success" as const,
    },
    {
      label: "Total Posted Sales",
      value: formatCurrency(String(sRow.totalAmount ?? 0)),
      subtitle: `${formatGrams(String(sRow.weightGrams ?? 0))} sold`,
      iconKey: "TrendingDown",
      tone: "brown" as const,
    },
  ];

  const reportItems = [
    {
      title: "Daybook",
      description:
        "Posted purchases, sales, receipts, payments, and exchanges for a chosen date window.",
      href: "/daybook",
      icon: BookOpen,
      accent: "#7A5035",
      role: "STAFF",
    },
    {
      title: "Cash Ledger",
      description:
        "Cash receipts, payments, shop expense, and capital with fixable opening balance and running balance.",
      href: "/reports/cash-ledger",
      icon: Banknote,
      accent: "#16A34A",
      role: "STAFF",
    },
    {
      title: "Bank Ledger",
      description:
        "Multi-bank ledger with fixable opening per account. Includes capital introduction/drawing and reversals.",
      href: "/reports/bank-ledger",
      icon: CreditCard,
      accent: "#2563EB",
      role: "STAFF",
    },
    {
      title: "Metal Ledger",
      description:
        "Stock movement weight ledger with metal in/out and running grams. Linked to purchases, sales, and exchanges.",
      href: "/reports/metal-ledger",
      icon: Weight,
      accent: "#C59A58",
      role: "STAFF",
    },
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
      title: "Exchange Report",
      description:
        "Posted exchange item register — Gross, Purity %, Fine, Actual purity %, Actual fine (legacy Tounch / AT layout).",
      href: "/reports/exchange",
      icon: ArrowLeftRight,
      accent: "#C59A58",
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
      title: "Transaction History",
      description:
        "Complete append-only StockMovement ledger report showing signed movements, audit linkages, and reversal tracking.",
      href: "/reports/transactions",
      icon: History,
      accent: "#EC4899",
      role: "STAFF",
    },
    {
      title: "Stock Ledger",
      description:
        "Search stock movements by reference, invoice, or user and inspect each movement.",
      href: "/transactions",
      icon: ScrollText,
      accent: "#A855F7",
      role: "STAFF",
    },
  ];

  return (
    <ReportsChrome
      title="Overview"
      subtitle="Authoritative transaction registers, inventory reconciliation, counterparty summaries, and profit analytics"
    >
      <ReportSummaryCards cards={cards} />

      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--brown-light)]">
          Report directory
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reportItems.map((item) => {
            const Icon = item.icon;
            const isRestricted = item.role === "ADMIN" && user.role !== "ADMIN";

            return (
              <div
                key={item.href}
                className="card group flex flex-col justify-between border-[var(--gs-border)] p-5 transition-all hover:border-[var(--gs-primary)]/50"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl border"
                      style={{
                        background: `${item.accent}15`,
                        borderColor: `${item.accent}30`,
                        color: item.accent,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    {item.role === "ADMIN" && (
                      <span className="rounded-full border border-red-500/20 bg-red-500/10 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        ADMIN ONLY
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--gs-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[var(--gs-border)] pt-3">
                  {isRestricted ? (
                    <span className="flex items-center gap-1.5 text-xs italic text-[var(--text-muted)]">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                      Requires ADMIN role
                    </span>
                  ) : (
                    <Link
                      href={item.href}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--gs-primary)] transition-colors hover:opacity-80"
                    >
                      <span>Open Report</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ReportsChrome>
  );
}
