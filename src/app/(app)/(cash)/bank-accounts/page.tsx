import { PageHeader } from "@/frontend/components/layout/page-header";
import { requireUser } from "@/backend/auth/session";
import { listBankAccounts } from "@/backend/services/bank-account-service";
import { BankAccountsClient } from "./bank-accounts-client";
export default async function BankAccountsPage() {
  const [user, accounts] = await Promise.all([requireUser(), listBankAccounts(true)]);
  return <div className="space-y-6"><PageHeader title="Bank Accounts" subtitle="Named shop accounts and balances. Account references are masked or operator-defined." /><BankAccountsClient initialAccounts={accounts.map((a) => ({ ...a, openingBalance: String(a.openingBalance) }))} admin={user.role === "ADMIN"} /></div>;
}
