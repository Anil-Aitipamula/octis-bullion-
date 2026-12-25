import { Suspense } from "react";
import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { DateFilterBar } from "@/frontend/components/ui/date-filter-bar";
import { DaybookMetalFilter } from "./daybook-metal-filter";
import { DaybookView } from "./daybook-view";
import { requireUser } from "@/backend/auth/session";
import { ensurePurchaseSchema } from "@/backend/db/ensure-purchase";
import { ensureSaleSchema } from "@/backend/db/ensure-sale";
import { ensureExchangeSchema } from "@/backend/db/ensure-exchange";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { getDaybookReport } from "@/backend/services/daybook-service";
import { resolveDateRange } from "@/shared/utils/dates";

export const metadata = { title: "Daybook — Bullion Reports" };

export default async function DaybookPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    period?: string;
    metalId?: string;
  }>;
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
  const metalId = query.metalId?.trim() || null;
  const report = await getDaybookReport({ dateFrom, dateTo, metalId });
  const rangeLabel = dateFrom || dateTo
    ? dateFrom === dateTo ? dateFrom : [dateFrom, dateTo].filter(Boolean).join(" to ")
    : "all dates";
  const metalName = report.metals.find((metal) => metal.id === report.metalId)?.name;

  return (
    <ReportsChrome
      title="Daybook"
      subtitle={
        metalName
          ? `Posted ${metalName} purchases, sales, and exchanges for ${rangeLabel}.`
          : `Posted purchases, sales, exchanges, refine, receipts, payments, and expenses for ${rangeLabel}.`
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Suspense
          fallback={
            <div className="text-xs text-[var(--brown-light)]">Loading date filter...</div>
          }
        >
          <DateFilterBar defaultPeriod="today" />
        </Suspense>
        <Suspense fallback={null}>
          <DaybookMetalFilter metals={report.metals} metalId={report.metalId} />
        </Suspense>
      </div>

      <DaybookView
        rows={report.rows}
        openingBalance={report.openingBalance}
        closingBalance={report.closingBalance}
        totals={report.totals}
        dateFrom={dateFrom}
        rangeLabel={rangeLabel}
        bankOpening={report.bankOpening}
        bankIn={report.bankIn}
        bankOut={report.bankOut}
        bankClosing={report.bankClosing}
        metalOpening={report.metalOpening}
        metalIn={report.metalIn}
        metalOut={report.metalOut}
        metalClosing={report.metalClosing}
      />
    </ReportsChrome>
  );
}
