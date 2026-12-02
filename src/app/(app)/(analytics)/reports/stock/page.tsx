import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { CurrentStockView } from "./current-stock-view";
import { requireUser } from "@/backend/auth/session";
import { getCurrentStockReport } from "@/backend/services/report-service";
import { Metal, Purity } from "@/backend/db";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = { title: "Current Stock Report — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function CurrentStockReportPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const [metals, purities, report] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    getCurrentStockReport({
      metalId: searchParams.metalId,
      purityId: searchParams.purityId,
      search: searchParams.search,
    }),
  ]);

  return (
    <ReportsChrome
      title="Current Stock Report"
      subtitle="Authoritative physical stock balance derived strictly from the StockMovement ledger"
    >

      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Filter metal or purity label..."
      />

      <CurrentStockView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
