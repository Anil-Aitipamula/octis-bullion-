import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { requireUser } from "@/backend/auth/session";
import { getCashLedgerReport } from "@/backend/services/ledger-report-service";
import { getCashLedgerOpening } from "@/backend/services/ledger-opening-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { CashLedgerView } from "./cash-ledger-view";

export const metadata = { title: "Cash Ledger — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string }>;
}

export default async function CashLedgerPage(props: PageProps) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const [report, cashOpening] = await Promise.all([
    getCashLedgerReport({
      dateFrom: searchParams.dateFrom,
      dateTo: searchParams.dateTo,
    }),
    getCashLedgerOpening(),
  ]);

  return (
    <ReportsChrome
      title="Cash Ledger"
      subtitle="Cash receipts, payments, expense and capital with fixable opening and running balance"
    >
      <CashLedgerView
        report={serializeForClient(report)}
        isAdmin={user.role === "ADMIN"}
        cashOpeningAmount={cashOpening.amount}
        cashOpeningAsOf={cashOpening.asOfDate || ""}
      />
    </ReportsChrome>
  );
}
