import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { ReportFilters } from "@/frontend/components/reports/report-filters";
import { requireUser } from "@/backend/auth/session";
import { listPendingInvoicePurchases } from "@/backend/services/purchase-service";
import { listPendingInvoiceSales } from "@/backend/services/sale-service";
import { listPendingInvoiceExchanges } from "@/backend/services/exchange-service";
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
  const [metals, purities, purchases, sales, exchanges] = await Promise.all([
    Metal.findAll({ where: { isActive: true }, attributes: ["id", "name", "code"], raw: true }),
    Purity.findAll({ where: { isActive: true }, attributes: ["id", "label", "metalId"], raw: true }),
    listPendingInvoicePurchases(filters),
    listPendingInvoiceSales(filters),
    listPendingInvoiceExchanges(filters),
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
    paymentMode: purchase.paymentMode,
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
      weightGrams: String(
        sale.items && sale.items.length > 0
          ? sale.items.reduce((sum, item) => sum + Number(item.weightGrams || 0), 0)
          : sale.weightGrams,
      ),
      ratePerGram: String(sale.ratePerGram),
      totalAmount: String(sale.totalAmount),
      paymentMode: sale.paymentMode,
      status: sale.status,
    })),
    ...exchanges.map((exchange) => ({
      id: exchange.id,
      kind: "Exchange" as const,
      invoiceNumber: exchange.voucherNumber,
      date: new Date(exchange.date).toISOString(),
      supplierName: exchange.partyName,
      supplierContact: exchange.contactNumber,
      metalName: exchange.metal?.name || "",
      purityLabel: exchange.purity?.label || "",
      weightGrams: String(exchange.fineWeight ?? exchange.grossWeight),
      ratePerGram: exchange.ratePerGram,
      totalAmount: exchange.totalAmount,
      paymentMode: exchange.paymentMode || "CASH",
      status: exchange.status,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <ReportsChrome
      title="Pending invoices"
      subtitle="Purchases, sales, and exchanges with a pending bill."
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
