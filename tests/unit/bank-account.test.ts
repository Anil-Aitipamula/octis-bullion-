import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { BankAccount, BankLedger, Counterparty, Payment, User } from "../../src/backend/db";
import { createPayment, cancelPayment, getPartyOutstanding } from "../../src/backend/services/payment-service";
import { bankLedgerForAccount, getTotalBankBalance, listBankAccounts, saveBankAccount } from "../../src/backend/services/bank-account-service";

describe("Phase 5 bank accounts", () => {
  let user: User; let party: Counterparty; let account: BankAccount; const paymentIds: string[] = [];
  beforeAll(async () => { user = (await User.findOne({ where: { role: "ADMIN" } }))!; party = await Counterparty.create({ name: `Bank Party ${Date.now()}`, type: "BOTH", isActive: true }); account = await saveBankAccount({ accountName: `Main Collection ${Date.now()}`, bankName: "Test Bank", accountReference: `••••${Date.now().toString().slice(-4)}`, openingBalance: "1000.00", isActive: true }); });
  afterAll(async () => { if (paymentIds.length) { await BankLedger.destroy({ where: { paymentId: paymentIds } }); await Payment.destroy({ where: { id: paymentIds } }); } await BankAccount.destroy({ where: { id: account.id } }); await Counterparty.destroy({ where: { id: party.id } }); });
  it("keeps individual opening balance, bank receipt, bank payment and total balance separate", async () => {
    const receipt = await createPayment({ type: "PAYMENT_RECEIVED", counterpartyId: party.id, amount: "250.00", paymentMode: "UPI", bankAccountId: account.id, createdById: user.id });
    const payment = await createPayment({ type: "PAYMENT_MADE", counterpartyId: party.id, amount: "90.00", paymentMode: "BANK_TRANSFER", bankAccountId: account.id, createdById: user.id }); paymentIds.push(receipt.id, payment.id);
    const row = (await listBankAccounts(true)).find((item) => item.id === account.id)!; expect(row.currentBalance).toBe("1160.00"); expect(await getTotalBankBalance()).toContain("1160.00");
    const ledger = await bankLedgerForAccount(account.id); expect(ledger.filter((entry) => entry.entryType === "POSTING")).toHaveLength(2);
    const partyBalance = await getPartyOutstanding(party.id); expect(new Decimal(partyBalance.netOutstanding).toString()).toBe("-160");
  });
  it("reverses only the cancelled payment's bank effect and keeps the payment history", async () => {
    const receipt = await createPayment({ type: "PAYMENT_RECEIVED", counterpartyId: party.id, amount: "40.00", paymentMode: "BANK_TRANSFER", bankAccountId: account.id, createdById: user.id }); paymentIds.push(receipt.id);
    await cancelPayment(receipt.id, user.id, "Test reversal"); const ledger = await bankLedgerForAccount(account.id); expect(ledger.filter((entry) => entry.paymentId === receipt.id)).toHaveLength(2);
    const row = (await listBankAccounts(true)).find((item) => item.id === account.id)!; expect(row.currentBalance).toBe("1160.00");
  });
  it("keeps cash and external Other outside named bank balances", async () => {
    const cash = await createPayment({ type: "PAYMENT_RECEIVED", counterpartyId: party.id, amount: "100.00", paymentMode: "CASH", cashDenominations: { 100: 1 }, createdById: user.id });
    const other = await createPayment({ type: "PAYMENT_RECEIVED", counterpartyId: party.id, amount: "60.00", paymentMode: "OTHER", createdById: user.id }); paymentIds.push(cash.id, other.id);
    const row = (await listBankAccounts(true)).find((item) => item.id === account.id)!; expect(row.currentBalance).toBe("1160.00");
  });
});
