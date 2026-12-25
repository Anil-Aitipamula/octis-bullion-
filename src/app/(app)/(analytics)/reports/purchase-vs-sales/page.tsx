import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { PurchaseVsSalesView } from "./purchase-vs-sales-view";
import { requireUser } from "@/backend/auth/session";
import { getPurchaseVsSalesReport } from "@/backend/services/report-service";
import { Metal, Purity } from "@/backend/db";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = { title: "Purchase vs Sales — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function PurchaseVsSalesPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const [metals, purities, report] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    getPurchaseVsSalesReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      metalId: searchParams.metalId,
      purityId: searchParams.purityId,
      search: searchParams.search,
    }),
  ]);

  return (
    <ReportsChrome
      title="Purchase vs Sales Report"
      subtitle="Comparative analysis of period trade volumes, unit rates, and net flows"
    >

      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search metal or purity..."
      />

      <PurchaseVsSalesView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
