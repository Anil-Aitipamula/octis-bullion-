import { ReportsChrome } from "@/frontend/components/reports/reports-chrome";
import { requireUser } from "@/backend/auth/session";
import { getBankLedgerReport } from "@/backend/services/ledger-report-service";
import { serializeForClient } from "@/shared/utils/serialize";
import { BankLedgerView } from "./bank-ledger-view";

export const metadata = { title: "Bank Ledger — Bullion Reports" };

interface PageProps {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; bankAccountId?: string }>;
}

export default async function BankLedgerPage(props: PageProps) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const report = await getBankLedgerReport({
    dateFrom: searchParams.dateFrom,
    dateTo: searchParams.dateTo,
    bankAccountId: searchParams.bankAccountId,
  });

  return (
    <ReportsChrome
      title="Bank Ledger"
      subtitle="Multi-bank transaction ledger linked to posted bank payments, capital, and reversals"
    >
      <BankLedgerView
        report={serializeForClient(report)}
        isAdmin={user.role === "ADMIN"}
      />
    </ReportsChrome>
  );
}
