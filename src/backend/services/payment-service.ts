import Decimal from "decimal.js";
import type { Transaction, WhereOptions } from "sequelize";
import {
  runTransaction,
  Op,
  Payment,
  Counterparty,
  Purchase,
  Sale,
  AuditLog,
  User,
  BankAccount,
  BankLedger,
} from "../db";
import { modeRequiresBankAccount } from "./bank-account-service";
import type { CashDenominationBreakdown } from "../db/models/Payment";
import { generateVoucherNumber } from "@/shared/voucher/generate-voucher-number";
import { VOUCHER_PREFIX } from "@/shared/voucher/prefixes";
import {
  findShopExpensePreset,
  shopExpensePartyLabel,
  VOUCHER_KIND,
  type VoucherKind,
} from "@/shared/domain/shop-expense";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";

export interface CreatePaymentInput {
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  counterpartyId?: string | null;
  amount: number | string;
  paymentMode: "CASH" | "BANK_TRANSFER" | "UPI" | "RTGS_NEFT" | "OTHER";
  bankAccountId?: string | null;
  date?: Date | string;
  referenceNumber?: string | null;
  linkedPurchaseId?: string | null;
  linkedSaleId?: string | null;
  cashDenominations?: CashDenominationBreakdown | null;
  notes?: string | null;
  createdById: string;
  voucherKind?: VoucherKind | string | null;
  expenseCategory?: string | null;
  expenseSubcategory?: string | null;
}

export interface PaymentFilterInput {
  counterpartyId?: string;
  type?: "ALL" | "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  status?: "ALL" | "POSTED" | "CANCELLED";
  paymentMode?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  linkedSaleId?: string;
  linkedPurchaseId?: string;
  limit?: number;
  offset?: number;
}

export interface PartyOutstandingSummary {
  counterparty: {
    id: string;
    name: string;
    type: "SUPPLIER" | "CUSTOMER" | "BOTH";
    phone: string | null;
  };
  totalPurchasesAmount: Decimal;
  totalSalesAmount: Decimal;
  totalPaymentsMade: Decimal;
  totalPaymentsReceived: Decimal;
  supplierPayableOutstanding: Decimal; // Shop owes supplier
  customerReceivableOutstanding: Decimal; // Customer owes shop
  netOutstanding: Decimal; // Positive = Customer owes shop; Negative = Shop owes party
  recentTransactions: Array<{
    id: string;
    date: Date;
    type:
      | "OPENING"
      | "PURCHASE"
      | "SALE"
      | "PAYMENT_MADE"
      | "PAYMENT_RECEIVED"
      | "CAPITAL_IN"
      | "CAPITAL_OUT";
    reference: string;
    amount: Decimal;
    status: string;
  }>;
}

/**
 * Validates that physical cash denomination breakdown matches total amount.
 */
export function calculateCashDenominationsTotal(denoms?: CashDenominationBreakdown | null): Decimal {
  if (!denoms) return new Decimal(0);
  let sum = new Decimal(0);
  if (denoms[500]) sum = sum.plus(new Decimal(denoms[500]).times(500));
  if (denoms[200]) sum = sum.plus(new Decimal(denoms[200]).times(200));
  if (denoms[100]) sum = sum.plus(new Decimal(denoms[100]).times(100));
  if (denoms[50]) sum = sum.plus(new Decimal(denoms[50]).times(50));
  if (denoms[20]) sum = sum.plus(new Decimal(denoms[20]).times(20));
  if (denoms[10]) sum = sum.plus(new Decimal(denoms[10]).times(10));
  if (denoms.coins) sum = sum.plus(new Decimal(denoms.coins));
  return sum;
}

/** Gold Shop–style PAY/REC/EXP/CAP/DRW-YY-NNNN. */
async function generatePaymentNumber(
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED",
  date?: Date | string | null,
  transaction?: import("sequelize").Transaction,
  voucherKind?: string | null,
): Promise<string> {
  let prefix: string =
    type === "PAYMENT_RECEIVED" ? VOUCHER_PREFIX.PAYMENT_RECEIVED : VOUCHER_PREFIX.PAYMENT_MADE;
  if (voucherKind === VOUCHER_KIND.SHOP_EXPENSE) prefix = VOUCHER_PREFIX.SHOP_EXPENSE;
  if (voucherKind === VOUCHER_KIND.CAPITAL_IN) prefix = VOUCHER_PREFIX.CAPITAL_IN;
  if (voucherKind === VOUCHER_KIND.CAPITAL_OUT) prefix = VOUCHER_PREFIX.CAPITAL_OUT;
  return generateVoucherNumber(prefix, date, { transaction });
}

/**
 * Record a payment or receipt transaction
 */
export async function createPayment(input: CreatePaymentInput): Promise<Payment> {
  if ((input.paymentMode as string) === "CHEQUE") {
    throw new Error("Cheque payments are not supported.");
  }
  const amountDec = new Decimal(input.amount);
  if (amountDec.lessThanOrEqualTo(0)) {
    throw new Error("Payment amount must be greater than zero");
  }

  if (input.paymentMode === "CASH" && input.cashDenominations) {
    const denomTotal = calculateCashDenominationsTotal(input.cashDenominations);
    if (!denomTotal.equals(amountDec)) {
      throw new Error(
        `Physical cash denominations total (₹${denomTotal.toString()}) does not match payment amount (₹${amountDec.toString()})`
      );
    }
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await insertPayment(input, amountDec);
    } catch (error) {
      lastError = error;
      const name = error instanceof Error ? error.name : "";
      if (attempt === 0 && name === "SequelizeUniqueConstraintError") continue;
      throw error;
    }
  }
  throw lastError;
}

async function insertPayment(input: CreatePaymentInput, amountDec: Decimal): Promise<Payment> {
  return runTransaction(async (t) => createPaymentInTransaction(t, input, amountDec));
}

/**
 * Create a payment/receipt voucher inside an open transaction.
 * Used when purchase/sale create posts cash+bank legs atomically.
 */
export async function createPaymentInTransaction(
  t: Transaction,
  input: CreatePaymentInput,
  amountDec = new Decimal(input.amount),
): Promise<Payment> {
  await ensurePaymentSchema();
  if (amountDec.lessThanOrEqualTo(0)) {
    throw new Error("Payment amount must be greater than zero");
  }
  if ((input.paymentMode as string) === "CHEQUE") {
    throw new Error("Cheque payments are not supported.");
  }
  if (input.paymentMode === "CASH" && input.cashDenominations) {
    const denomTotal = calculateCashDenominationsTotal(input.cashDenominations);
    if (!denomTotal.equals(amountDec)) {
      throw new Error(
        `Physical cash denominations total (₹${denomTotal.toString()}) does not match payment amount (₹${amountDec.toString()})`,
      );
    }
  }

  const voucherKind = (input.voucherKind || VOUCHER_KIND.PARTY).toString();
  const isShopExpense = voucherKind === VOUCHER_KIND.SHOP_EXPENSE;
  const isCapital =
    voucherKind === VOUCHER_KIND.CAPITAL_IN || voucherKind === VOUCHER_KIND.CAPITAL_OUT;

  if (isShopExpense) {
    if (!input.expenseCategory?.trim()) throw new Error("Select an expense category.");
    if (!findShopExpensePreset(input.expenseCategory)) {
      throw new Error("Unknown expense category.");
    }
    if (input.type !== "PAYMENT_MADE") {
      throw new Error("Shop expense must be recorded as money paid out.");
    }
  }
  if (isCapital && !input.counterpartyId) {
    throw new Error("Select an owner or partner party for capital / drawing.");
  }
  if (!isShopExpense && !input.counterpartyId) {
    throw new Error("Counterparty is required");
  }

  let counterparty: Counterparty | null = null;
  if (input.counterpartyId) {
    counterparty = await Counterparty.findByPk(input.counterpartyId, { transaction: t });
    if (!counterparty) throw new Error("Counterparty not found");
  }

  if (input.paymentMode === "CASH" && input.bankAccountId) {
    throw new Error("Cash payments cannot be assigned to a bank account.");
  }
  if (input.paymentMode === "OTHER" && input.bankAccountId) {
    throw new Error("Other mode is external/unallocated and cannot be assigned to a bank account.");
  }
  let bankAccount: BankAccount | null = null;
  if (modeRequiresBankAccount(input.paymentMode)) {
    if (!input.bankAccountId) {
      throw new Error("Select a bank account for bank / UPI / RTGS payments so the bank tile stays in sync.");
    }
    bankAccount = await BankAccount.findOne({
      where: { id: input.bankAccountId, isActive: true },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!bankAccount) throw new Error("Selected bank account is unavailable.");
  }

  if (input.linkedPurchaseId) {
    const purchase = await Purchase.findByPk(input.linkedPurchaseId, {
      attributes: ["id"],
      transaction: t,
    });
    if (!purchase) throw new Error("Linked purchase invoice not found");
  }

  if (input.linkedSaleId) {
    const sale = await Sale.findByPk(input.linkedSaleId, {
      attributes: ["id"],
      transaction: t,
    });
    if (!sale) throw new Error("Linked sale invoice not found");
  }

  const paymentNumber = await generatePaymentNumber(input.type, input.date, t, voucherKind);
  const partyName = isShopExpense
    ? shopExpensePartyLabel(input.expenseCategory!, input.expenseSubcategory)
    : counterparty!.name;

  const payment = await Payment.create(
    {
      paymentNumber,
      type: input.type,
      counterpartyId: counterparty?.id || null,
      partyName,
      date: input.date ? new Date(input.date) : new Date(),
      amount: amountDec.toFixed(2),
      paymentMode: input.paymentMode,
      bankAccountId: bankAccount?.id || null,
      referenceNumber: input.referenceNumber?.trim() || null,
      linkedPurchaseId: input.linkedPurchaseId || null,
      linkedSaleId: input.linkedSaleId || null,
      cashDenominations: input.cashDenominations || null,
      voucherKind,
      expenseCategory: isShopExpense ? input.expenseCategory!.trim() : null,
      expenseSubcategory: isShopExpense
        ? input.expenseSubcategory?.trim() || null
        : null,
      status: "POSTED",
      notes: input.notes?.trim() || null,
      createdById: input.createdById,
      chequeStatus: null,
    },
    { transaction: t },
  );
  if (bankAccount) {
    await BankLedger.create(
      {
        bankAccountId: bankAccount.id,
        paymentId: payment.id,
        entryType: "POSTING",
        direction: input.type === "PAYMENT_RECEIVED" ? "CREDIT" : "DEBIT",
        amount: amountDec.toFixed(2),
        entryDate: payment.date,
      },
      { transaction: t },
    );
  }

  await refreshInvoicePaymentDoneFlag(t, input.linkedPurchaseId, input.linkedSaleId);

  await AuditLog.create(
    {
      entityType: "PAYMENT",
      entityId: payment.id,
      action: "CREATE",
      actorId: input.createdById,
      nextState: payment.toJSON(),
      description: `Payment posted: ${payment.paymentNumber}`,
    },
    { transaction: t },
  );

  return payment;
}

/** Cancel POSTED payments matching `where` inside an open transaction (with bank ledger reverse). */
export async function cancelPostedPaymentsInTransaction(
  t: Transaction,
  actorId: string,
  reason: string,
  where: WhereOptions,
): Promise<number> {
  const payments = await Payment.findAll({
    where: { ...where, status: "POSTED" },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  const now = new Date();
  for (const payment of payments) {
    const beforeState = payment.toJSON();
    await payment.update(
      {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledById: actorId,
        cancelReason: reason.trim(),
      },
      { transaction: t },
    );
    if (payment.bankAccountId) {
      await BankLedger.create(
        {
          bankAccountId: payment.bankAccountId,
          paymentId: payment.id,
          entryType: "REVERSAL",
          direction: payment.type === "PAYMENT_RECEIVED" ? "DEBIT" : "CREDIT",
          amount: payment.amount,
          entryDate: now,
        },
        { transaction: t },
      );
    }
    await AuditLog.create(
      {
        entityType: "PAYMENT",
        entityId: payment.id,
        action: "CANCEL",
        actorId,
        prevState: beforeState,
        nextState: payment.toJSON(),
        description: `Payment cancelled with parent document: ${payment.paymentNumber}`,
      },
      { transaction: t },
    );
  }
  return payments.length;
}

/** Sum posted linked vouchers and set paymentDone only when fully covered. */
export async function refreshInvoicePaymentDoneFlag(
  t: Transaction,
  linkedPurchaseId?: string | null,
  linkedSaleId?: string | null,
) {
  if (linkedPurchaseId) {
    const purchase = await Purchase.findByPk(linkedPurchaseId, {
      attributes: ["id", "totalAmount", "paymentDone"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (purchase) {
      const rows = await Payment.findAll({
        where: { linkedPurchaseId, status: "POSTED" },
        attributes: ["amount"],
        transaction: t,
      });
      const paid = rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
      const total = new Decimal(purchase.totalAmount || 0);
      const paymentDone = total.lte(0) ? paid.gt(0) : paid.plus(0.009).gte(total);
      if (purchase.paymentDone !== paymentDone) {
        purchase.paymentDone = paymentDone;
        await purchase.save({ transaction: t });
      }
    }
  }
  if (linkedSaleId) {
    const sale = await Sale.findByPk(linkedSaleId, {
      attributes: ["id", "totalAmount", "paymentDone"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (sale) {
      const rows = await Payment.findAll({
        where: { linkedSaleId, status: "POSTED" },
        attributes: ["amount"],
        transaction: t,
      });
      const paid = rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
      const total = new Decimal(sale.totalAmount || 0);
      const paymentDone = total.lte(0) ? paid.gt(0) : paid.plus(0.009).gte(total);
      if (sale.paymentDone !== paymentDone) {
        sale.paymentDone = paymentDone;
        await sale.save({ transaction: t });
      }
    }
  }
}

/** Posted amount paid against a purchase or sale (for UI status). */
export async function sumLinkedPayments(
  opts: { purchaseId?: string; saleId?: string },
  transaction?: Transaction,
): Promise<Decimal> {
  const where = opts.purchaseId
    ? { linkedPurchaseId: opts.purchaseId, status: "POSTED" as const }
    : { linkedSaleId: opts.saleId, status: "POSTED" as const };
  const rows = await Payment.findAll({
    where,
    attributes: ["amount"],
    transaction,
  });
  return rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
}

/**
 * Reverses a posted payment non-destructively
 */
export async function cancelPayment(
  paymentId: string,
  cancelledById: string,
  reason: string
): Promise<Payment> {
  if (!reason || !reason.trim()) {
    throw new Error("Cancellation reason is mandatory");
  }

  return await runTransaction(async (t) => {
    const payment = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!payment) throw new Error("Payment record not found");

    if (payment.status === "CANCELLED") {
      throw new Error("Payment is already cancelled");
    }

    const beforeState = payment.toJSON();
    const now = new Date();

    await payment.update(
      {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledById,
        cancelReason: reason.trim(),
      },
      { transaction: t }
    );
    if (payment.bankAccountId) await BankLedger.create({ bankAccountId: payment.bankAccountId, paymentId: payment.id, entryType: "REVERSAL", direction: payment.type === "PAYMENT_RECEIVED" ? "DEBIT" : "CREDIT", amount: payment.amount, entryDate: now }, { transaction: t });

    await refreshInvoicePaymentDoneFlag(t, payment.linkedPurchaseId, payment.linkedSaleId);

    await AuditLog.create(
      {
        entityType: "PAYMENT",
        entityId: payment.id,
        action: "CANCEL",
        actorId: cancelledById,
        prevState: beforeState,
        nextState: payment.toJSON(),
      },
      { transaction: t }
    );

    return payment;
  });
}

/**
 * List payment records with filters
 */
export async function getPaymentsList(filters: PaymentFilterInput = {}) {
  await ensurePaymentSchema();
  const where: any = {};

  if (filters.counterpartyId) {
    where.counterpartyId = filters.counterpartyId;
  }

  if (filters.type && filters.type !== "ALL") {
    where.type = filters.type;
  }

  if (filters.status && filters.status !== "ALL") {
    where.status = filters.status;
  }

  if (filters.paymentMode) {
    where.paymentMode = filters.paymentMode;
  }

  if (filters.linkedSaleId) {
    where.linkedSaleId = filters.linkedSaleId;
  }

  if (filters.linkedPurchaseId) {
    where.linkedPurchaseId = filters.linkedPurchaseId;
  }

  if (filters.dateFrom || filters.dateTo) {
    where.date = {};
    if (filters.dateFrom) where.date[Op.gte] = new Date(`${filters.dateFrom}T00:00:00.000Z`);
    if (filters.dateTo) where.date[Op.lte] = new Date(`${filters.dateTo}T23:59:59.999Z`);
  }

  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { paymentNumber: { [Op.like]: q } },
      { partyName: { [Op.like]: q } },
      { referenceNumber: { [Op.like]: q } },
      { notes: { [Op.like]: q } },
    ];
  }

  const { rows, count } = await Payment.findAndCountAll({
    where,
    include: [
      { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone", "type"] },
      {
        model: Purchase,
        as: "purchase",
        attributes: ["id", "invoiceNumber", "totalAmount", "weightGrams"],
      },
      {
        model: Sale,
        as: "sale",
        attributes: ["id", "invoiceNumber", "totalAmount", "weightGrams"],
      },
      { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
      { model: BankAccount, as: "bankAccount", attributes: ["id", "accountName", "bankName", "accountReference"] },
    ],
    order: [["date", "DESC"], ["createdAt", "DESC"]],
    ...(filters.limit ? { limit: filters.limit } : {}),
    offset: filters.offset || 0,
  });

  return { payments: rows, totalCount: count };
}

/**
 * Calculates live party outstanding balance and chronological ledger
 */
export async function getPartyOutstanding(counterpartyId: string): Promise<PartyOutstandingSummary> {
  await ensurePaymentSchema();
  const counterparty = await Counterparty.findByPk(counterpartyId);
  if (!counterparty) {
    throw new Error("Counterparty not found");
  }

  // 1. Fetch all POSTED purchases for supplier
  const purchases = await Purchase.findAll({
    where: { counterpartyId, status: "POSTED" },
    attributes: ["id", "invoiceNumber", "date", "totalAmount", "status"],
    order: [["date", "ASC"]],
  });

  // 2. Fetch all POSTED sales for customer
  const sales = await Sale.findAll({
    where: { counterpartyId, status: "POSTED" },
    attributes: ["id", "invoiceNumber", "date", "totalAmount", "status"],
    order: [["date", "ASC"]],
  });

  // 3. Fetch all POSTED payments made to supplier (includes drawings / expense-linked party pays)
  const paymentsMade = await Payment.findAll({
    where: { counterpartyId, type: "PAYMENT_MADE", status: "POSTED" },
    attributes: ["id", "paymentNumber", "date", "amount", "status", "voucherKind"],
    order: [["date", "ASC"]],
  });

  // 4. Fetch all POSTED payments received from customer (includes capital introduction)
  const paymentsReceived = await Payment.findAll({
    where: { counterpartyId, type: "PAYMENT_RECEIVED", status: "POSTED" },
    attributes: ["id", "paymentNumber", "date", "amount", "status", "voucherKind"],
    order: [["date", "ASC"]],
  });

  // Computations
  let totalPurchasesAmount = new Decimal(0);
  purchases.forEach((p) => {
    totalPurchasesAmount = totalPurchasesAmount.plus(new Decimal(p.totalAmount.toString()));
  });

  let totalSalesAmount = new Decimal(0);
  sales.forEach((s) => {
    totalSalesAmount = totalSalesAmount.plus(new Decimal(s.totalAmount.toString()));
  });

  let totalPaymentsMade = new Decimal(0);
  paymentsMade.forEach((p) => {
    totalPaymentsMade = totalPaymentsMade.plus(new Decimal(p.amount.toString()));
  });

  let totalPaymentsReceived = new Decimal(0);
  paymentsReceived.forEach((p) => {
    totalPaymentsReceived = totalPaymentsReceived.plus(new Decimal(p.amount.toString()));
  });

  const openingDebit = new Decimal(counterparty.openingDebit || 0);
  const openingCredit = new Decimal(counterparty.openingCredit || 0);
  const supplierPayableOutstanding = totalPurchasesAmount.minus(totalPaymentsMade).plus(openingCredit);
  const customerReceivableOutstanding = totalSalesAmount.minus(totalPaymentsReceived).plus(openingDebit);

  // Net: (Sales + Payments Made) - (Purchases + Payments Received)
  const netOutstanding = customerReceivableOutstanding.minus(supplierPayableOutstanding);

  // Combine chronological history (opening first in list when present)
  const recentTransactions: Array<{
    id: string;
    date: Date;
    type:
      | "OPENING"
      | "PURCHASE"
      | "SALE"
      | "PAYMENT_MADE"
      | "PAYMENT_RECEIVED"
      | "CAPITAL_IN"
      | "CAPITAL_OUT";
    reference: string;
    amount: Decimal;
    status: string;
  }> = [];

  if (!openingDebit.isZero() || !openingCredit.isZero()) {
    const openingDate = counterparty.openingBalanceDate
      ? new Date(`${String(counterparty.openingBalanceDate).slice(0, 10)}T00:00:00`)
      : new Date(0);
    recentTransactions.push({
      id: `opening-${counterparty.id}`,
      date: openingDate,
      type: "OPENING",
      reference: "Opening Balance",
      amount: openingDebit.minus(openingCredit),
      status: "OPENING",
    });
  }

  purchases.forEach((p) => {
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type: "PURCHASE",
      reference: p.invoiceNumber,
      amount: new Decimal(p.totalAmount.toString()),
      status: p.status,
    });
  });

  sales.forEach((s) => {
    recentTransactions.push({
      id: s.id,
      date: s.date,
      type: "SALE",
      reference: s.invoiceNumber,
      amount: new Decimal(s.totalAmount.toString()),
      status: s.status,
    });
  });

  function paymentLedgerType(
    voucherKind: string | null | undefined,
    fallback: "PAYMENT_MADE" | "PAYMENT_RECEIVED",
  ): "PAYMENT_MADE" | "PAYMENT_RECEIVED" | "CAPITAL_IN" | "CAPITAL_OUT" {
    const kind = String(voucherKind || "").toUpperCase();
    if (kind === "CAPITAL_IN") return "CAPITAL_IN";
    if (kind === "CAPITAL_OUT") return "CAPITAL_OUT";
    return fallback;
  }

  paymentsMade.forEach((p) => {
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type: paymentLedgerType(p.voucherKind, "PAYMENT_MADE"),
      reference: p.paymentNumber,
      amount: new Decimal(p.amount.toString()),
      status: p.status,
    });
  });

  paymentsReceived.forEach((p) => {
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type: paymentLedgerType(p.voucherKind, "PAYMENT_RECEIVED"),
      reference: p.paymentNumber,
      amount: new Decimal(p.amount.toString()),
      status: p.status,
    });
  });

  // Sort descending by date; keep OPENING pinned after same-day items by using earliest date
  recentTransactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return {
    counterparty: {
      id: counterparty.id,
      name: counterparty.name,
      type: counterparty.type,
      phone: counterparty.phone,
    },
    totalPurchasesAmount,
    totalSalesAmount,
    totalPaymentsMade,
    totalPaymentsReceived,
    supplierPayableOutstanding,
    customerReceivableOutstanding,
    netOutstanding,
    recentTransactions,
  };
}
