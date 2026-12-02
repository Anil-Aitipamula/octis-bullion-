import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { PurchaseRegisterView } from "./purchase-register-view";
import { requireUser } from "@/backend/auth/session";
import { getPurchaseRegisterReport } from "@/backend/services/report-service";
import { Metal, Purity } from "@/backend/db";
import { serializeForClient } from "@/shared/utils/serialize";

export const metadata = { title: "Purchase Register — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    status?: string;
    search?: string;
  }>;
}

export default async function PurchaseRegisterPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const [metals, purities, report] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    getPurchaseRegisterReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
      metalId: searchParams.metalId,
      purityId: searchParams.purityId,
      status: searchParams.status,
      search: searchParams.search,
    }),
  ]);

  return (
    <ReportsChrome
      title="Purchase Register"
      subtitle="Itemized bullion purchase journal with strict cancellation exclusion and weighted average cost derivation"
    >

      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={true}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search invoice #, supplier name, notes..."
      />

      <PurchaseRegisterView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
