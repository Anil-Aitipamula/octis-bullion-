import Decimal from "decimal.js";
import { BankAccount, BankLedger, Payment, runTransaction } from "@/lib/db";

export const BANK_LINKED_MODES = ["BANK_TRANSFER", "UPI", "CHEQUE", "RTGS_NEFT"] as const;
export function modeRequiresBankAccount(mode: string) { return (BANK_LINKED_MODES as readonly string[]).includes(mode); }

export async function listBankAccounts(includeInactive = false) {
  const accounts = await BankAccount.findAll({ where: includeInactive ? {} : { isActive: true }, order: [["bankName", "ASC"], ["accountName", "ASC"]] });
  const ledgers = await BankLedger.findAll({ attributes: ["bankAccountId", "direction", "amount"] });
  const byAccount = new Map<string, Decimal>();
  for (const entry of ledgers) byAccount.set(entry.bankAccountId, (byAccount.get(entry.bankAccountId) || new Decimal(0)).plus(entry.direction === "CREDIT" ? entry.amount : new Decimal(entry.amount).negated()));
  return accounts.map((account) => ({ ...account.get({ plain: true }), currentBalance: new Decimal(account.openingBalance || 0).plus(byAccount.get(account.id) || 0).toFixed(2) }));
}

export async function getTotalBankBalance() {
  const accounts = await listBankAccounts(true);
  return accounts.reduce((total, account) => total.plus(account.currentBalance), new Decimal(0)).toFixed(2);
}

export async function saveBankAccount(input: { id?: string; accountName: string; bankName: string; accountReference: string; openingBalance: string; isActive: boolean }) {
  const opening = new Decimal(input.openingBalance || 0); if (!opening.isFinite()) throw new Error("Opening balance is invalid.");
  if (!input.accountName.trim() || !input.bankName.trim() || !input.accountReference.trim()) throw new Error("Account name, bank name, and account reference are required.");
  return runTransaction(async (t) => {
    if (input.id) { const existing = await BankAccount.findByPk(input.id, { transaction: t, lock: t.LOCK.UPDATE }); if (!existing) throw new Error("Bank account not found."); await existing.update({ accountName: input.accountName.trim(), bankName: input.bankName.trim(), accountReference: input.accountReference.trim(), openingBalance: opening.toFixed(2), isActive: input.isActive }, { transaction: t }); return existing; }
    return BankAccount.create({ accountName: input.accountName.trim(), bankName: input.bankName.trim(), accountReference: input.accountReference.trim(), openingBalance: opening.toFixed(2), isActive: input.isActive }, { transaction: t });
  });
}

export async function bankLedgerForAccount(bankAccountId: string) {
  return BankLedger.findAll({ where: { bankAccountId }, include: [{ model: Payment, as: "payment", attributes: ["paymentNumber", "partyName", "paymentMode", "referenceNumber", "status"] }], order: [["entryDate", "DESC"], ["createdAt", "DESC"]] });
}
