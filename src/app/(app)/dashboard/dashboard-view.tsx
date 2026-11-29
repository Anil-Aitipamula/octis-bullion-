import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  History,
  Package,
  ShoppingCart,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { outstandingMeaning } from "@/lib/outstanding-sign";
import { formatCurrency, formatDate, formatGrams } from "@/lib/utils/helpers";
import type { DashboardActivityRow, DashboardSnapshot } from "@/lib/services/dashboard-service";
import { BalanceLookup } from "./balance-lookup";

function datedHref(href: string, snapshot: DashboardSnapshot) {
  const params = new URLSearchParams();
  if (snapshot.dateFrom) params.set("dateFrom", snapshot.dateFrom);
  if (snapshot.dateTo) params.set("dateTo", snapshot.dateTo);
  const query = params.toString();
  return query ? `${href}?${query}` : href;
}

export function DashboardView({ snapshot, parties }: { snapshot: DashboardSnapshot; parties: Array<{ id: string; name: string; phone: string | null }> }) {
  const rangeLabel = snapshot.dateFrom || snapshot.dateTo
    ? `${snapshot.dateFrom || "Start"} to ${snapshot.dateTo || "Today"}`
    : "All posted documents";

  return (
    <div className="space-y-6">
      {snapshot.error && (
        <p className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-primary)]">
          {snapshot.error}
        </p>
      )}

      <p className="text-xs text-[var(--text-tertiary)]">{rangeLabel}. Draft and cancelled documents are excluded from purchase, sale, receipt, and payment totals.</p>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric
          label="Gold stock"
          value={formatGrams(snapshot.stock.goldGrams)}
          detail="Current vault. Not limited by the date filter."
          href="/stock"
          tone="gold"
        />
        <Metric
          label="Silver stock"
          value={formatGrams(snapshot.stock.silverGrams)}
          detail="Current vault. Not limited by the date filter."
          href="/stock-inventory"
          tone="silver"
        />
        <Metric
          label="Posted purchases"
          value={formatCurrency(snapshot.purchases.amount)}
          detail={purchaseDetail(snapshot)}
          href={datedHref("/reports/purchases", snapshot)}
          tone="neutral"
        />
        <Metric
          label="Posted sales"
          value={formatCurrency(snapshot.sales.amount)}
          detail={salesDetail(snapshot)}
          href={datedHref("/reports/sales", snapshot)}
          tone="neutral"
        />
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Metric
          label="Posted receipts"
          value={formatCurrency(snapshot.receiptsAmount)}
          detail="All payment modes. Not a cash drawer."
          href="/payments"
          tone="neutral"
        />
        <Metric
          label="Posted payments"
          value={formatCurrency(snapshot.paymentsAmount)}
          detail="All payment modes. Not a bank balance."
          href="/payments"
          tone="neutral"
        />
        <Metric
          label="Outstanding balance"
          value={formatCurrency(snapshot.outstanding.balance)}
          detail={outstandingMeaning(snapshot.outstanding.balance)}
          href="/outstanding"
          tone="neutral"
        />
        <Metric
          label="Pending invoices"
          value={String(snapshot.pendingInvoices)}
          detail={`${snapshot.activeParties} active parties · ${snapshot.activeBookings} active bookings`}
          href={datedHref("/reports/pending-invoices", snapshot)}
          tone="neutral"
        />
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Metric
          label="Cash balance"
          value={formatCurrency(snapshot.shopMoney.cash)}
          detail="Last drawer count plus later posted cash. Not party outstanding."
          href="/cash-closing"
          tone="neutral"
        />
        <Metric
          label="Bank balance"
          value={formatCurrency(snapshot.shopMoney.bank)}
          detail="Posted bank, UPI, cheque, RTGS and other modes together. Named bank accounts are not stored."
          href="/payments"
          tone="neutral"
        />
        <Metric
          label="Cash and bank"
          value={formatCurrency(snapshot.shopMoney.totalMoney)}
          detail="Shop money only. Gold, silver, and party outstanding stay separate."
          href="/payments"
          tone="neutral"
        />
      </section>
      {(snapshot.shopMoney.bankAccounts || []).length > 0 && <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4"><p className="text-xs font-semibold text-[var(--text-secondary)]">Bank accounts</p><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{snapshot.shopMoney.bankAccounts!.map((account) => <div key={account.id} className="rounded-lg border border-[var(--border-primary)] px-3 py-2"><p className="text-xs font-medium text-[var(--text-primary)]">{account.accountName}</p><p className="text-[10px] text-[var(--text-muted)]">{account.bankName} · {account.accountReference}</p><p className="mt-1 font-mono text-sm font-bold">{formatCurrency(account.currentBalance)}</p></div>)}</div></section>}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Exchange fine" value={formatGrams(snapshot.activity.exchangeFine)} detail={`${snapshot.activity.exchangeCount} posted exchanges`} href="/exchanges" tone="gold" />
        <Metric label="Sale bookings" value={String(snapshot.activity.bookingSaleCount)} detail="Not cancelled" href="/rate-blocks" tone="neutral" />
        <Metric label="Purchase bookings" value={String(snapshot.activity.bookingPurchaseCount)} detail="Not cancelled. Delivery does not create a purchase." href="/rate-blocks" tone="neutral" />
        <Metric label="Refine documents" value={String(snapshot.activity.refineCount)} detail="In the selected dates" href="/refines" tone="silver" />
      </section>
      <BalanceLookup parties={parties} />

      <section className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Shortcut href="/purchases" icon={<ShoppingCart className="w-4 h-4" />} label="Purchases" />
        <Shortcut href="/sales" icon={<TrendingDown className="w-4 h-4" />} label="Sales" />
        <Shortcut href="/payments" icon={<Wallet className="w-4 h-4" />} label="Payments" />
        <Shortcut href="/outstanding" icon={<BookOpen className="w-4 h-4" />} label="Outstanding" />
        <Shortcut href="/stock" icon={<Package className="w-4 h-4" />} label="Stock Master" />
        <Shortcut href="/rate-blocks" icon={<BookmarkCheck className="w-4 h-4" />} label="Bookings" />
        <Shortcut href={datedHref("/reports/debit-credit", snapshot)} icon={<BookOpen className="w-4 h-4" />} label="Debit Credit" />
        <Shortcut href="/transactions" icon={<History className="w-4 h-4" />} label="Ledger" />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Purity stock" href="/stock" action="Stock Master">
          <SimpleTable
            columns={["Metal", "Purity", "Available"]}
            empty="No metal is currently on hand."
            rows={snapshot.stock.rows.map((row) => [
              row.metalName,
              row.purityLabel,
              <span key={row.id} className={row.metalCode === "GOLD" ? "text-[#8A6230]" : "text-[var(--text-secondary)]"}>
                {formatGrams(row.grams)}
              </span>,
            ])}
          />
          <p className="px-4 py-2 text-[11px] text-[var(--text-tertiary)] border-t border-[var(--border-primary)]">
            Receivable {formatCurrency(snapshot.outstanding.receivable)} · Payable {formatCurrency(snapshot.outstanding.payable)}. These are the Debit Credit totals for the same date window.
          </p>
        </Panel>
        <Panel title="Recent stock movements" href="/transactions" action="Ledger">
          <SimpleTable
            columns={["When", "Event", "Weight"]}
            empty="No stock movements yet."
            rows={snapshot.recentMovements.map((row) => [
              formatDate(row.date),
              row.event,
              formatGrams(row.weightGrams),
            ])}
          />
        </Panel>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ActivityPanel title="Recent purchases" href="/purchases" rows={snapshot.recentPurchases} money />
        <ActivityPanel title="Recent sales" href="/sales" rows={snapshot.recentSales} money />
        <ActivityPanel title="Recent payments" href="/payments" rows={snapshot.recentPayments} money />
        <ActivityPanel title="Recent bookings" href="/rate-blocks" rows={snapshot.recentBookings} />
        <ActivityPanel title="Recent exchanges" href="/exchanges" rows={snapshot.recentExchanges} />
        <ActivityPanel title="Recent refine" href="/refines" rows={snapshot.recentRefines} />
      </section>
    </div>
  );
}

function purchaseDetail(snapshot: DashboardSnapshot) {
  const base = `${snapshot.purchases.postedCount} posted · ${formatGrams(snapshot.purchases.weightGrams)}`;
  if (snapshot.purchases.thisMonthAmount == null) return base;
  return `${base}. This month ${formatCurrency(snapshot.purchases.thisMonthAmount)} (${snapshot.purchases.thisMonthCount} posted)`;
}

function salesDetail(snapshot: DashboardSnapshot) {
  const base = `${snapshot.sales.postedCount} posted · ${formatGrams(snapshot.sales.weightGrams)}`;
  if (snapshot.sales.thisMonthAmount == null) return base;
  return `${base}. This month ${formatCurrency(snapshot.sales.thisMonthAmount)} (${snapshot.sales.thisMonthCount} posted)`;
}

function Metric({
  label,
  value,
  detail,
  href,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  href: string;
  tone: "gold" | "silver" | "neutral";
}) {
  const toneClass = tone === "gold"
    ? "bg-[#C59A58]/10 text-[#8A6230]"
    : tone === "silver"
      ? "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
      : "bg-[var(--bg-secondary)] text-[var(--text-tertiary)]";
  return (
    <Link href={href} className="block rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4 hover:border-[#C59A58]/50">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">{label}</p>
        <span className={`h-2 w-2 rounded-full ${toneClass}`} />
      </div>
      <p className="mt-2 font-mono text-xl font-semibold text-[var(--text-primary)]">{value}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-tertiary)]">{detail}</p>
    </Link>
  );
}

function Shortcut({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-card)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#C59A58]/50">
      <span className="flex items-center gap-2">{icon}{label}</span>
      <ArrowRight className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
    </Link>
  );
}

function Panel({
  title,
  href,
  action,
  children,
}: {
  title: string;
  href: string;
  action: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-primary)]">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-[#8A6230]">{action}</Link>
      </div>
      {children}
    </section>
  );
}

function SimpleTable({
  columns,
  rows,
  empty,
}: {
  columns: string[];
  rows: React.ReactNode[][];
  empty: string;
}) {
  if (rows.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-[var(--text-tertiary)]">{empty}</p>;
  }
  return (
    <table className="w-full text-xs">
      <thead className="text-[10px] uppercase tracking-wide text-[var(--text-tertiary)]">
        <tr>
          {columns.map((column) => (
            <th key={column} className="px-4 py-2 text-left font-semibold">{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className="border-t border-[var(--border-primary)]">
            {row.map((cell, cellIndex) => (
              <td key={cellIndex} className="px-4 py-2 text-[var(--text-primary)] font-mono">{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ActivityPanel({
  title,
  href,
  rows,
  money = false,
}: {
  title: string;
  href: string;
  rows: DashboardActivityRow[];
  money?: boolean;
}) {
  return (
    <Panel title={title} href={href} action="Open">
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-[var(--text-tertiary)]">Nothing in this window.</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.id} className="grid grid-cols-[1fr_auto] gap-3 px-4 py-2.5 border-t border-[var(--border-primary)] first:border-t-0">
              <div>
                <Link href={row.href} className="text-xs font-semibold text-[var(--text-primary)]">{row.primary}</Link>
                <p className="text-[11px] text-[var(--text-tertiary)]">{row.secondary} · {row.status || "Recorded"} · {formatDate(row.date)}</p>
              </div>
              {row.amount && (
                <p className="font-mono text-xs text-[var(--text-primary)]">
                  {money ? formatCurrency(row.amount) : row.amount}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
