import { Suspense } from "react";
import Link from "next/link";
import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { requireUser } from "@/backend/auth/session";
import { ExchangeEntry, Payment, Purchase, Sale } from "@/backend/db";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { resolveDateRange, shopDayEnd, shopDayStart } from "@/shared/utils/dates";
import { formatCurrency, formatGrams } from "@/shared/utils/helpers";

export const metadata = { title: "Daybook — Bullion Reports" };

export default async function DaybookPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  await requireUser();
  await Promise.all([
    ensurePurchaseSchema(),
    ensureSaleSchema(),
    ensureExchangeSchema(),
    ensurePartyCreditSchema(),
  ]);
  const query = await searchParams;
  const { from: dateFrom, to: dateTo } = resolveDateRange({
    ...query,
    dateFrom: query.dateFrom || (!query.period && !query.dateTo ? query.date : undefined),
    dateTo: query.dateTo || (!query.period && !query.dateFrom ? query.date : undefined),
  }, "today");
  const { Op } = await import("sequelize");
  const range = dateFrom || dateTo ? {
    date: {
      ...(dateFrom ? { [Op.gte]: shopDayStart(dateFrom) } : {}),
      ...(dateTo ? { [Op.lte]: shopDayEnd(dateTo) } : {}),
    },
  } : {};
  const [purchases, sales, payments, exchanges] = await Promise.all([
    Purchase.findAll({ where: { status: "POSTED", ...range }, order: [["date", "ASC"]] }),
    Sale.findAll({ where: { status: "POSTED", ...range }, order: [["date", "ASC"]] }),
    Payment.findAll({ where: { status: "POSTED", ...range }, order: [["date", "ASC"]] }),
    ExchangeEntry.findAll({ where: { status: "POSTED", ...range }, order: [["date", "ASC"]] }),
  ]);
  const rows = [
    ...purchases.map((row) => ({
      href: "/purchases",
      kind: "Purchase",
      ref: row.invoiceNumber,
      party: row.supplierName,
      amount: formatCurrency(String(row.totalAmount)),
      weight: formatGrams(String(row.weightGrams)),
    })),
    ...sales.map((row) => ({
      href: "/sales",
      kind: "Sale",
      ref: row.invoiceNumber,
      party: row.buyerName,
      amount: formatCurrency(String(row.totalAmount)),
      weight: formatGrams(String(row.weightGrams)),
    })),
    ...payments.map((row) => ({
      href: "/payments",
      kind: row.type === "PAYMENT_RECEIVED" ? "Receipt" : "Payment",
      ref: row.paymentNumber,
      party: row.partyName,
      amount: formatCurrency(String(row.amount)),
      weight: row.paymentMode,
    })),
    ...exchanges.map((row) => ({
      href: "/exchanges",
      kind: `Exchange ${row.mode}`,
      ref: row.voucherNumber,
      party: row.partyName,
      amount: "—",
      weight: formatGrams(String(row.fineWeight || row.grossWeight)),
    })),
  ];
  const rangeLabel = dateFrom || dateTo
    ? dateFrom === dateTo ? dateFrom : [dateFrom, dateTo].filter(Boolean).join(" to ")
    : "all dates";

  return (
    <ReportsChrome
      title="Daybook"
      subtitle={`Posted purchases, sales, receipts, payments, and exchanges for ${rangeLabel}.`}
    >
      <Suspense
        fallback={
          <div className="text-xs text-[var(--brown-light)]">Loading date filter...</div>
        }
      >
        <DateFilterBar defaultPeriod="today" />
      </Suspense>

      <div className="card overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="border-b border-[var(--gs-border)] px-4 py-3">
          <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Day Report
          </h3>
          <p className="text-[11px] text-[var(--brown-light)]">{rangeLabel}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-left text-xs">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Reference</th>
                <th>Party</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Weight or mode</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-sm font-medium"
                    style={{ color: "#c9a96e" }}
                  >
                    Adjust date range and filters, then click Generate Report.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.kind}-${row.ref}`}>
                    <td className="font-semibold">{row.kind}</td>
                    <td>
                      <Link
                        href={row.href}
                        className="font-mono font-bold text-[var(--gs-primary)] hover:underline"
                      >
                        {row.ref}
                      </Link>
                    </td>
                    <td>{row.party}</td>
                    <td className="text-right font-mono">{row.amount}</td>
                    <td className="text-right font-mono">{row.weight}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ReportsChrome>
  );
}
