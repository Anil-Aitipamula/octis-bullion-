import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  FlaskConical,
  History,
  Landmark,
  Package,
  ShoppingCart,
  Scale,
  TrendingDown,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  FileWarning,
  Coins,
} from "lucide-react";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency, formatDate, formatGrams } from "@/shared/utils/helpers";
import type { DashboardActivityRow, DashboardSnapshot } from "@/backend/services/dashboard-service";
import { BalanceLookup } from "./balance-lookup";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";

function datedHref(href: string, snapshot: DashboardSnapshot) {
  const params = new URLSearchParams();
  if (snapshot.dateFrom) params.set("dateFrom", snapshot.dateFrom);
  if (snapshot.dateTo) params.set("dateTo", snapshot.dateTo);
  const query = params.toString();
  return query ? `${href}?${query}` : href;
}

export function DashboardView({
  snapshot,
  parties,
}: {
  snapshot: DashboardSnapshot;
  parties: Array<{ id: string; name: string; phone: string | null }>;
}) {
  const rangeLabel =
    snapshot.dateFrom || snapshot.dateTo
      ? `${snapshot.dateFrom || "Start"} → ${snapshot.dateTo || "Today"}`
      : "All posted documents";

  const outstandingTone =
    Number(snapshot.outstanding.balance) < 0
      ? "alert"
      : Number(snapshot.outstanding.balance) > 0
        ? "success"
        : "warm";

  return (
    <div className="space-y-6">
      {snapshot.error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {snapshot.error}
        </p>
      )}

      <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2 text-[11px] text-[var(--brown-light)]">
        <span className="font-semibold text-[var(--brown)]">{rangeLabel}</span>
        <span className="mx-1.5 text-[var(--gs-border)]">·</span>
        Draft and cancelled documents are excluded from purchase, sale, receipt, and payment totals.
      </div>

      <GsKpiGrid cols={4}>
        <LinkMetric href="/stock">
          <GsKpiCard
            label="Gold stock"
            value={formatGrams(snapshot.stock.goldGrams)}
            sub="Current vault"
            icon={Coins}
            tone="gold"
          />
        </LinkMetric>
        <LinkMetric href="/stock">
          <GsKpiCard
            label="Silver stock"
            value={formatGrams(snapshot.stock.silverGrams)}
            sub="Current vault"
            icon={Package}
            tone="warm"
          />
        </LinkMetric>
        <LinkMetric href={datedHref("/reports/purchases", snapshot)}>
          <GsKpiCard
            label="Posted purchases"
            value={formatCurrency(snapshot.purchases.amount)}
            sub={`${snapshot.purchases.postedCount} docs · ${formatGrams(snapshot.purchases.weightGrams)}`}
            icon={ShoppingCart}
            tone="brown"
          />
        </LinkMetric>
        <LinkMetric href={datedHref("/reports/sales", snapshot)}>
          <GsKpiCard
            label="Posted sales"
            value={formatCurrency(snapshot.sales.amount)}
            sub={`${snapshot.sales.postedCount} docs · ${formatGrams(snapshot.sales.weightGrams)}`}
            icon={TrendingDown}
            tone="gold"
          />
        </LinkMetric>
      </GsKpiGrid>

      <GsKpiGrid cols={4}>
        <LinkMetric href="/payments">
          <GsKpiCard
            label="Posted receipts"
            value={formatCurrency(snapshot.receiptsAmount)}
            sub="All modes"
            icon={ArrowDownLeft}
            tone="success"
          />
        </LinkMetric>
        <LinkMetric href="/payments">
          <GsKpiCard
            label="Posted payments"
            value={formatCurrency(snapshot.paymentsAmount)}
            sub="All modes"
            icon={ArrowUpRight}
            tone="gold"
          />
        </LinkMetric>
        <LinkMetric href="/outstanding">
          <GsKpiCard
            label="Outstanding balance"
            value={formatCurrency(snapshot.outstanding.balance)}
            sub={outstandingMeaning(snapshot.outstanding.balance)}
            icon={Scale}
            tone={outstandingTone}
          />
        </LinkMetric>
        <LinkMetric href={datedHref("/reports/pending-invoices", snapshot)}>
          <GsKpiCard
            label="Pending invoices"
            value={String(snapshot.pendingInvoices)}
            sub={`${snapshot.activeParties} parties · ${snapshot.activeBookings} bookings`}
            icon={FileWarning}
            tone="warm"
          />
        </LinkMetric>
      </GsKpiGrid>

      <GsKpiGrid cols={3}>
        <LinkMetric href="/cash-closing">
          <GsKpiCard
            label="Cash balance"
            value={formatCurrency(snapshot.shopMoney.cash)}
            sub="Last drawer count + later cash"
            icon={Wallet}
            tone="success"
          />
        </LinkMetric>
        <LinkMetric href="/payments">
          <GsKpiCard
            label="Bank balance"
            value={formatCurrency(snapshot.shopMoney.bank)}
            sub="Bank, UPI, RTGS and other modes"
            icon={Landmark}
            tone="brown"
          />
        </LinkMetric>
        <LinkMetric href="/payments">
          <GsKpiCard
            label="Cash and bank"
            value={formatCurrency(snapshot.shopMoney.totalMoney)}
            sub="Shop money only"
            icon={Wallet}
            tone="gold"
          />
        </LinkMetric>
      </GsKpiGrid>

      {(snapshot.shopMoney.bankAccounts || []).length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
          <div className="border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-4 py-3">
            <h2 className="text-sm font-bold text-[var(--brown)]">Bank accounts</h2>
          </div>
          <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {snapshot.shopMoney.bankAccounts!.map((account) => (
              <div
                key={account.id}
                className="rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2.5"
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">{account.accountName}</p>
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  {account.bankName} · {account.accountReference}
                </p>
                <p className="mt-1 font-mono text-sm font-bold text-[var(--brown)]">
                  {formatCurrency(account.currentBalance)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <GsKpiGrid cols={4}>
        <LinkMetric href="/exchanges">
          <GsKpiCard
            label="Exchange fine"
            value={formatGrams(snapshot.activity.exchangeFine)}
            sub={`${snapshot.activity.exchangeCount} posted`}
            icon={Scale}
            tone="gold"
          />
        </LinkMetric>
        <LinkMetric href="/rate-blocks">
          <GsKpiCard
            label="Sale bookings"
            value={String(snapshot.activity.bookingSaleCount)}
            sub="Not cancelled"
            icon={BookmarkCheck}
            tone="success"
          />
        </LinkMetric>
        <LinkMetric href="/rate-blocks">
          <GsKpiCard
            label="Purchase bookings"
            value={String(snapshot.activity.bookingPurchaseCount)}
            sub="Not cancelled"
            icon={BookmarkCheck}
            tone="warm"
          />
        </LinkMetric>
        <LinkMetric href="/refines">
          <GsKpiCard
            label="Refine documents"
            value={String(snapshot.activity.refineCount)}
            sub="In selected dates"
            icon={FlaskConical}
            tone="brown"
          />
        </LinkMetric>
      </GsKpiGrid>

      <BalanceLookup parties={parties} />

      <section className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Quick links</h2>
        </div>
        <div className="grid grid-cols-2 gap-2 p-3 md:grid-cols-4 lg:grid-cols-7">
          <Shortcut href="/purchases" icon={<ShoppingCart className="h-4 w-4" />} label="Purchases" />
          <Shortcut href="/sales" icon={<TrendingDown className="h-4 w-4" />} label="Sales" />
          <Shortcut href="/payments" icon={<Wallet className="h-4 w-4" />} label="Payments" />
          <Shortcut href="/outstanding" icon={<BookOpen className="h-4 w-4" />} label="Outstanding" />
          <Shortcut href="/stock" icon={<Package className="h-4 w-4" />} label="Stock Master" />
          <Shortcut href="/rate-blocks" icon={<BookmarkCheck className="h-4 w-4" />} label="Bookings" />
          <Shortcut href="/transactions" icon={<History className="h-4 w-4" />} label="Ledger" />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Purity stock" href="/stock" action="Stock Master">
          <SimpleTable
            columns={["Metal", "Purity", "Available"]}
            empty="No metal is currently on hand."
            rows={snapshot.stock.rows.map((row) => [
              row.metalName,
              row.purityLabel,
              <span
                key={row.id}
                className={
                  row.metalCode === "GOLD" ? "text-[#8A6230]" : "text-[var(--text-secondary)]"
                }
              >
                {formatGrams(row.grams)}
              </span>,
            ])}
          />
          <p className="border-t border-[var(--gs-border)] px-4 py-2 text-[11px] text-[var(--text-tertiary)]">
            Receivable {formatCurrency(snapshot.outstanding.receivable)} · Payable{" "}
            {formatCurrency(snapshot.outstanding.payable)}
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

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

function LinkMetric({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block transition-transform hover:-translate-y-0.5">
      {children}
    </Link>
  );
}

function Shortcut({
  href,
  icon,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2.5 text-xs font-semibold text-[var(--brown)] transition-colors hover:border-[var(--gs-primary)] hover:bg-[var(--cream-dark)]/40"
    >
      <span className="flex items-center gap-2 text-[var(--gs-primary)]">
        {icon}
        <span className="text-[var(--brown)]">{label}</span>
      </span>
      <ArrowRight className="h-3.5 w-3.5 text-[var(--brown-light)]" />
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
    <section className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
      <div className="flex items-center justify-between border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 px-4 py-3">
        <h2 className="text-sm font-bold text-[var(--brown)]">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-[var(--gs-primary)] hover:underline">
          {action}
        </Link>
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
    <table className="table-gold w-full text-xs">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} className="px-4 py-2 text-left font-semibold">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className="border-t border-[var(--gs-border)] hover:bg-[var(--cream)]/50">
            {row.map((cell, cellIndex) => (
              <td key={cellIndex} className="px-4 py-2 font-mono text-[var(--text-primary)]">
                {cell}
              </td>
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
        <p className="px-4 py-8 text-center text-sm text-[var(--text-tertiary)]">
          Nothing in this window.
        </p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li
              key={row.id}
              className="grid grid-cols-[1fr_auto] gap-3 border-t border-[var(--gs-border)] px-4 py-2.5 first:border-t-0 hover:bg-[var(--cream)]/60"
            >
              <div>
                <Link
                  href={row.href}
                  className="text-xs font-semibold text-[var(--gs-primary)] hover:underline"
                >
                  {row.primary}
                </Link>
                <p className="text-[11px] text-[var(--text-tertiary)]">
                  {row.secondary} · {row.status || "Recorded"} · {formatDate(row.date)}
                </p>
              </div>
              {row.amount && (
                <p className="font-mono text-xs font-semibold text-[var(--text-primary)]">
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
