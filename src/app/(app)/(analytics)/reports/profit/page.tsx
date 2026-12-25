import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { ProfitReportView } from "./profit-report-view";
import { requireUser } from "@/backend/auth/session";
import { getBullionProfitReport } from "@/backend/services/report-service";
import { Metal, Purity } from "@/backend/db";
import { ShieldAlert } from "lucide-react";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = { title: "Bullion Profit Report — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function BullionProfitPage(props: PageProps) {
  const user = await requireUser();
  const searchParams = await props.searchParams;

  if (user.role !== "ADMIN") {
    return (
      <ReportsChrome
        title="Bullion Profit Report"
        subtitle="Realized gross profit analytics and acquisition cost basis"
      >
        <div className="space-y-3 rounded-2xl border border-red-500/20 bg-[var(--bg-card)] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10 text-red-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Access Restricted — ADMIN Only
          </h2>
          <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
            The Bullion Profit Report contains confidential financial valuation and margin metrics. Only users with the ADMIN role are authorized to view this report.
          </p>
        </div>
      </ReportsChrome>
    );
  }

  const [metals, purities, report] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    getBullionProfitReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      metalId: searchParams.metalId,
      purityId: searchParams.purityId,
      search: searchParams.search,
    }),
  ]);

  return (
    <ReportsChrome
      title="Bullion Profit Report"
      subtitle="Realized gross profit and cost basis derived using the Weighted Average Cost methodology"
    >

      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search metal or purity..."
      />

      <ProfitReportView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
