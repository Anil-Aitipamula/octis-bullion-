import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { requireUser } from "@/backend/auth/session";
import { listPendingInvoicePurchases } from "@/backend/services/purchase-service";
import { listPendingInvoiceSales } from "@/backend/services/sale-service";
import { Metal, Purity } from "@/backend/db";
import { PendingInvoicesView } from "./pending-invoices-view";

export const metadata = { title: "Pending Invoices — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{
    dateFrom?: string;
    dateTo?: string;
    metalId?: string;
    purityId?: string;
    search?: string;
  }>;
}

export default async function PendingInvoicesPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;

  const filters = {
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
    metalId: searchParams.metalId,
    purityId: searchParams.purityId,
    search: searchParams.search,
  };
  const [metals, purities, purchases, sales] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    listPendingInvoicePurchases(filters),
    listPendingInvoiceSales(filters),
  ]);

  const rows = [
    ...purchases.map((purchase) => ({
    id: purchase.id,
    kind: "Purchase" as const,
    invoiceNumber: purchase.invoiceNumber,
    date: new Date(purchase.date).toISOString(),
    supplierName: purchase.supplierName,
    supplierContact: purchase.supplierContact,
    metalName: purchase.metal?.name || "",
    purityLabel: purchase.purity?.label || "",
    weightGrams: String(purchase.weightGrams),
    ratePerGram: String(purchase.ratePerGram),
    totalAmount: String(purchase.totalAmount),
    status: purchase.status,
  })),
    ...sales.map((sale) => ({
      id: sale.id,
      kind: "Sale" as const,
      invoiceNumber: sale.invoiceNumber,
      date: new Date(sale.date).toISOString(),
      supplierName: sale.buyerName,
      supplierContact: sale.buyerContact,
      metalName: sale.metal?.name || "",
      purityLabel: sale.purity?.label || "",
      weightGrams: String(sale.weightGrams),
      ratePerGram: String(sale.ratePerGram),
      totalAmount: String(sale.totalAmount),
      status: sale.status,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <ReportsChrome
      title="Pending invoices"
      subtitle="Bank purchases and sales marked pending. Each row is the original transaction."
    >
      <ReportFilters
        metals={metals}
        purities={purities}
        showStatus={false}
        showMetalPurity={true}
        showSearch={true}
        searchPlaceholder="Search invoice or party..."
      />
      <PendingInvoicesView rows={rows} />
    </ReportsChrome>
  );
}
