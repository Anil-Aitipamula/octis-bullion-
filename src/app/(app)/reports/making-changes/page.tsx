import { PageHeader } from "@/components/page-header";
import { ReportsNav } from "@/components/reports/reports-nav";
import { ReportFilters } from "@/components/reports/report-filters";
import { requireUser } from "@/lib/auth/session";
import { Metal, Purity } from "@/lib/db";
import { listSales } from "@/lib/services/sale-service";
import { findMakingChanges } from "@/lib/utils/making-compare";
import { MakingChangesView } from "./making-changes-view";

export const metadata = { title: "Making Changes — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function MakingChangesPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const [metals, purities, sales] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    listSales(),
  ]);

  const history = sales
    .filter((sale) => sale.status !== "CANCELLED" && sale.counterpartyId)
    .flatMap((sale) => {
      const items = sale.items && sale.items.length > 0 ? sale.items : [null];
      return items.map((item, index) => ({
        id: item?.id || `${sale.id}-${index}`,
        saleId: sale.id,
        counterpartyId: sale.counterpartyId ?? null,
        partyName: sale.counterparty?.name || sale.buyerName,
        invoiceNumber: sale.invoiceNumber,
        date: new Date(sale.date).toISOString(),
        metalId: item?.metalId || sale.metalId,
        metalName: item?.metal?.name || sale.metal?.name || "",
        purityId: item?.purityId || sale.purityId,
        purityLabel: item?.purity?.label || sale.purity?.label || "",
        makingCharge: item
          ? (item.makingCharge != null ? String(item.makingCharge) : null)
          : (sale.makingCharge != null ? String(sale.makingCharge) : null),
        ratePerGram: String(item?.ratePerGram ?? sale.ratePerGram),
        totalAmount: String(item?.totalAmount ?? sale.totalAmount),
        weightGrams: String(item?.weightGrams ?? sale.weightGrams),
      }));
    });

  const query = searchParams.search?.trim().toLowerCase() || "";
  const rows = findMakingChanges(history).filter((row) => {
    if (searchParams.metalId && row.metalId !== searchParams.metalId) return false;
    if (searchParams.purityId && row.purityId !== searchParams.purityId) return false;
    const day = row.date.slice(0, 10);
    if (searchParams.dateFrom && day < searchParams.dateFrom) return false;
    if (searchParams.dateTo && day > searchParams.dateTo) return false;
    if (!query) return true;
    return (
      row.partyName.toLowerCase().includes(query) ||
      row.invoiceNumber.toLowerCase().includes(query) ||
      row.previousInvoice.toLowerCase().includes(query)
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Making changes"
        subtitle="A party appears when the stored making charge differs from their previous sale of the same metal and purity."
      />
      <ReportsNav />
      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search party or invoice..."
      />
      <MakingChangesView rows={rows} />
    </div>
  );
}
