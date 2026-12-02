import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { requireUser } from "@/backend/auth/session";
import { getCashLedgerReport } from "@/backend/services/ledger-report-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { CashLedgerView } from "./cash-ledger-view";

export const metadata = { title: "Cash Ledger — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string }>;
}

export default async function CashLedgerPage(props: PageProps) {
  await requireUser();
  const searchParams = await props.searchParams;
  const report = await getCashLedgerReport({
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
  });

  return (
    <ReportsChrome
      title="Cash Ledger"
      subtitle="Posted cash receipts and payments with opening and running balance"
    >
      <CashLedgerView report={serializeForClient(report)} />
    </ReportsChrome>
  );
}
