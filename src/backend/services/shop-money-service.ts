import Decimal from "decimal.js";
import { CashClosing, Payment } from "@/backend/db";
import { shopMoneyFromPayments, type ShopMoneyBalances } from "@/shared/domain/shop-money";
import { getTotalBankBalance, listBankAccounts } from "./bank-account-service";

export async function getShopMoneyBalances(): Promise<ShopMoneyBalances> {
  const [payments, closing] = await Promise.all([
    Payment.findAll({
      where: { status: "POSTED" },
      attributes: ["amount", "type", "paymentMode", "date"],
    }),
    CashClosing.findOne({
      order: [["closingDate", "DESC"], ["createdAt", "DESC"]],
      attributes: ["closingDate", "physicalBalance"],
    }),
  ]);

  const closingDate = closing?.closingDate;
  const closingDay = closingDate instanceof Date
    ? `${closingDate.getFullYear()}-${String(closingDate.getMonth() + 1).padStart(2, "0")}-${String(closingDate.getDate()).padStart(2, "0")}`
    : String(closingDate || "").slice(0, 10);

  const cashOnly = shopMoneyFromPayments(
    payments.map((payment) => ({
      amount: payment.amount,
      type: payment.type,
      paymentMode: payment.paymentMode,
      date: payment.date,
    })),
    closing
      ? { closingDate: closingDay, physicalBalance: closing.physicalBalance }
      : null
  );
  const [bank, bankAccounts] = await Promise.all([getTotalBankBalance(), listBankAccounts(false)]);
  return { ...cashOnly, bank, totalMoney: new Decimal(cashOnly.cash).plus(bank).toFixed(2), bankModes: bankAccounts.map((account) => ({ mode: account.accountName, balance: account.currentBalance })), bankAccounts };
}
