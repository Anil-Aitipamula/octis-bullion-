import Decimal from "decimal.js";
import type { Transaction, WhereOptions } from "sequelize";
import {
  runTransaction,
  Op,
  Payment,
  Counterparty,
  Purchase,
  Sale,
  Metal,
  Purity,
  AuditLog,
  User,
  BankAccount,
  BankLedger,
  ExchangeEntry,
  PartySettlement,
  PartyCreditEntry,
  PartyWriteOff,
  sequelize,
} from "../db";
import type { Role } from "../db/types";
import { UnauthorizedError } from "./stock-service";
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
import { shopCalendarDay, shopDayEnd, shopDayKey, shopDayStart } from "@/shared/utils/dates";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import {
  addOverpaymentCreditInTransaction,
  deductPartyCreditOnPayoutInTransaction,
  reverseCreditForWhereInTransaction,
  type PartyCreditBook,
} from "./party-credit-service";
import {
  createDocWriteOffInTransaction,
  reverseWriteOffsForWhereInTransaction,
  sumDocWaivedExcess,
} from "./writeoff-helpers";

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
  writeOffAmount?: number | string | null;
  cashDenominations?: CashDenominationBreakdown | null;
  notes?: string | null;
  createdById: string;
  voucherKind?: VoucherKind | string | null;
  expenseCategory?: string | null;
  expenseSubcategory?: string | null;
  /** Internal: caller (sale/purchase/exchange) manages invoice excess credit directly. */
  skipCreditTracking?: boolean;
  /** Preserve the original credit book when replacing an invoice-linked voucher. */
  linkedCreditBook?: PartyCreditBook;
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
  storeCreditBalance: Decimal; // Customer store credit (available to apply on future sales)
  vendorCreditBalance: Decimal; // Vendor credit / advance (available to apply on future purchases)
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
      | "CAPITAL_OUT"
      | "WRITE_OFF";
    typeLabel: string;
    reference: string;
    amount: Decimal;
    status: string;
    metal: string | null;
    weightGrams: string | null;
    ratePerGram: string | null;
    cashAmount: string | null;
    bankAmount: string | null;
    mode: string | null;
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

async function ensurePaymentPostingSchema(input: CreatePaymentInput) {
  await ensurePaymentSchema();
  if (input.voucherKind !== VOUCHER_KIND.SHOP_EXPENSE || input.linkedPurchaseId || input.linkedSaleId) {
    await ensurePartyCreditSchema();
  }
}

async function insertPayment(input: CreatePaymentInput, amountDec: Decimal): Promise<Payment> {
  await ensurePaymentPostingSchema(input);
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
  await ensurePaymentPostingSchema(input);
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

  let linkedSale: Sale | null = null;
  let linkedPurchase: Purchase | null = null;
  let priorLinkedPaid = new Decimal(0);
  let priorWaivedExcess = new Decimal(0);
  let priorCustomerOpen = new Decimal(0);
  let priorVendorOpen = new Decimal(0);
  const rawWriteOff = new Decimal(input.writeOffAmount || 0).toDecimalPlaces(2);
  if (!rawWriteOff.isFinite() || rawWriteOff.lt(0)) {
    throw new Error("Write-off amount cannot be negative.");
  }
  if (rawWriteOff.gt(0) && (voucherKind !== VOUCHER_KIND.PARTY || (!input.linkedSaleId && !input.linkedPurchaseId))) {
    throw new Error("Link a sale or purchase bill to apply a bill-wise write-off.");
  }
  if ((input.linkedSaleId && input.type !== "PAYMENT_RECEIVED") ||
      (input.linkedPurchaseId && input.type !== "PAYMENT_MADE")) {
    throw new Error("Link a receipt to a sale or a payment to a purchase.");
  }

  if (input.linkedPurchaseId) {
    linkedPurchase = await Purchase.findByPk(input.linkedPurchaseId, {
      attributes: ["id", "invoiceNumber", "status", "totalAmount", "creditUsed", "excessCredit", "writeOffAmount"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!linkedPurchase) throw new Error("Linked purchase invoice not found");
    if (linkedPurchase.status === "CANCELLED") throw new Error("Cannot post a payment against a cancelled purchase.");
    if (!input.skipCreditTracking) {
      priorLinkedPaid = await sumLinkedPayments({ purchaseId: linkedPurchase.id }, t);
      priorWaivedExcess = await sumDocWaivedExcess(
        { purchaseId: linkedPurchase.id, book: "RECEIVABLE" },
        t,
      );
    }
  }

  if (input.linkedSaleId) {
    linkedSale = await Sale.findByPk(input.linkedSaleId, {
      attributes: ["id", "invoiceNumber", "status", "totalAmount", "creditUsed", "excessCredit", "writeOffAmount"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!linkedSale) throw new Error("Linked sale invoice not found");
    if (linkedSale.status === "CANCELLED") throw new Error("Cannot post a receipt against a cancelled sale.");
    if (!input.skipCreditTracking) {
      priorLinkedPaid = await sumLinkedPayments({ saleId: linkedSale.id }, t);
      priorWaivedExcess = await sumDocWaivedExcess(
        { saleId: linkedSale.id, book: "PAYABLE" },
        t,
      );
    }
  }

  let effectiveWriteOff = new Decimal(0);
  let effectiveExcessWriteOff = new Decimal(0);
  if (rawWriteOff.gt(0)) {
    const invoice = linkedSale ?? linkedPurchase;
    if (!invoice) throw new Error("Link a sale or purchase bill to apply a bill-wise write-off.");
    const priorApplied = Decimal.max(
      0,
      priorLinkedPaid.minus(invoice.excessCredit || 0).minus(priorWaivedExcess),
    )
      .plus(invoice.creditUsed || 0)
      .plus(invoice.writeOffAmount || 0);
    const remainingDue = Decimal.max(0, new Decimal(invoice.totalAmount || 0).minus(priorApplied));
    const shortfall = Decimal.max(0, remainingDue.minus(amountDec)).toDecimalPlaces(2);
    const rawExcess = Decimal.max(0, amountDec.minus(remainingDue)).toDecimalPlaces(2);
    const excessAmt = rawExcess.gt(0.009) ? rawExcess : new Decimal(0);

    if (shortfall.gt(0)) {
      if (rawWriteOff.gt(shortfall.plus(0.009))) {
        throw new Error(
          `Write-off (₹${rawWriteOff.toFixed(2)}) cannot exceed the remaining unpaid balance on ${invoice.invoiceNumber} (₹${shortfall.toFixed(2)}).`,
        );
      }
      effectiveWriteOff = Decimal.min(rawWriteOff, shortfall).toDecimalPlaces(2);
    } else if (excessAmt.gt(0)) {
      if (rawWriteOff.gt(excessAmt.plus(0.009))) {
        throw new Error(
          `Write-off (₹${rawWriteOff.toFixed(2)}) cannot exceed overpayment excess on ${invoice.invoiceNumber} (₹${excessAmt.toFixed(2)}).`,
        );
      }
      effectiveExcessWriteOff = Decimal.min(rawWriteOff, excessAmt).toDecimalPlaces(2);
    } else {
      throw new Error(
        `Write-off cannot be applied because ${invoice.invoiceNumber} has no remaining balance or overpayment excess.`,
      );
    }
  }

  if (
    !input.skipCreditTracking &&
    voucherKind === VOUCHER_KIND.PARTY &&
    counterparty &&
    !input.linkedSaleId &&
    !input.linkedPurchaseId &&
    !input.referenceNumber?.startsWith("EX-")
  ) {
    const [
      salesSum,
      salesWriteOffSum,
      purchasesSum,
      purchasesWriteOffSum,
      receivedSum,
      madeSum,
      standaloneRecWriteOffSum,
      standalonePayWriteOffSum,
      saleExcessPayableWaivedSum,
      purchaseExcessReceivableWaivedSum,
    ] = await Promise.all([
      Sale.sum("totalAmount", { where: { counterpartyId: counterparty.id, status: "POSTED" }, transaction: t }),
      Sale.sum("writeOffAmount", { where: { counterpartyId: counterparty.id, status: "POSTED" }, transaction: t }),
      Purchase.sum("totalAmount", { where: { counterpartyId: counterparty.id, status: "POSTED" }, transaction: t }),
      Purchase.sum("writeOffAmount", { where: { counterpartyId: counterparty.id, status: "POSTED" }, transaction: t }),
      Payment.sum("amount", { where: { counterpartyId: counterparty.id, type: "PAYMENT_RECEIVED", status: "POSTED" }, transaction: t }),
      Payment.sum("amount", { where: { counterpartyId: counterparty.id, type: "PAYMENT_MADE", status: "POSTED" }, transaction: t }),
      PartyWriteOff.sum("amount", {
        where: {
          counterpartyId: counterparty.id,
          book: "RECEIVABLE",
          saleId: null,
          purchaseId: null,
          exchangeId: null,
          status: "POSTED",
        },
        transaction: t,
      }),
      PartyWriteOff.sum("amount", {
        where: {
          counterpartyId: counterparty.id,
          book: "PAYABLE",
          saleId: null,
          purchaseId: null,
          exchangeId: null,
          status: "POSTED",
        },
        transaction: t,
      }),
      PartyWriteOff.sum("amount", {
        where: {
          counterpartyId: counterparty.id,
          book: "PAYABLE",
          saleId: { [Op.ne]: null },
          status: "POSTED",
        },
        transaction: t,
      }),
      PartyWriteOff.sum("amount", {
        where: {
          counterpartyId: counterparty.id,
          book: "RECEIVABLE",
          purchaseId: { [Op.ne]: null },
          status: "POSTED",
        },
        transaction: t,
      }),
    ]);
    priorCustomerOpen = Decimal.max(
      0,
      new Decimal(salesSum || 0)
        .minus(salesWriteOffSum || 0)
        .minus(standaloneRecWriteOffSum || 0)
        .plus(saleExcessPayableWaivedSum || 0)
        .plus(counterparty.openingDebit || 0)
        .minus(receivedSum || 0),
    );
    priorVendorOpen = Decimal.max(
      0,
      new Decimal(purchasesSum || 0)
        .minus(purchasesWriteOffSum || 0)
        .minus(standalonePayWriteOffSum || 0)
        .plus(purchaseExcessReceivableWaivedSum || 0)
        .plus(counterparty.openingCredit || 0)
        .minus(madeSum || 0),
    );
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
      writeOffAmount: effectiveWriteOff.toFixed(2),
      excessWriteOffAmount: effectiveExcessWriteOff.toFixed(2),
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

  if (!input.skipCreditTracking && voucherKind === VOUCHER_KIND.PARTY && counterparty) {
    if (input.type === "PAYMENT_RECEIVED" && linkedSale) {
      if (effectiveWriteOff.gt(0)) {
        linkedSale.writeOffAmount = new Decimal(linkedSale.writeOffAmount || 0)
          .plus(effectiveWriteOff)
          .toFixed(2);
        await linkedSale.save({ transaction: t });
      }
      if (effectiveExcessWriteOff.gt(0)) {
        await createDocWriteOffInTransaction(t, {
          counterpartyId: counterparty.id,
          book: "PAYABLE",
          amount: effectiveExcessWriteOff,
          actorId: input.createdById,
          date: payment.date,
          saleId: linkedSale.id,
          paymentId: payment.id,
          reason: `Overpayment excess waived on ${linkedSale.invoiceNumber}`,
        });
      }
      const priorApplied = Decimal.max(
        0,
        priorLinkedPaid.minus(linkedSale.excessCredit || 0).minus(priorWaivedExcess),
      )
        .plus(linkedSale.creditUsed || 0)
        .plus(linkedSale.writeOffAmount || 0);
      const remainingDue = Decimal.max(0, new Decimal(linkedSale.totalAmount || 0).minus(priorApplied));
      const excess = Decimal.max(
        0,
        amountDec.minus(remainingDue).minus(effectiveExcessWriteOff),
      ).toDecimalPlaces(2);
      if (excess.gt(0.009)) {
        linkedSale.excessCredit = new Decimal(linkedSale.excessCredit || 0).plus(excess).toFixed(2);
        await linkedSale.save({ transaction: t });
        await addOverpaymentCreditInTransaction(t, {
          counterpartyId: counterparty.id,
          creditBook: input.linkedCreditBook ?? "CUSTOMER",
          amount: excess,
          actorId: input.createdById,
          saleId: linkedSale.id,
          paymentId: payment.id,
          reference: linkedSale.invoiceNumber,
          description: `Overpayment credit — ${linkedSale.invoiceNumber}`,
        });
      }
    } else if (input.type === "PAYMENT_MADE" && linkedPurchase) {
      if (effectiveWriteOff.gt(0)) {
        linkedPurchase.writeOffAmount = new Decimal(linkedPurchase.writeOffAmount || 0)
          .plus(effectiveWriteOff)
          .toFixed(2);
        await linkedPurchase.save({ transaction: t });
      }
      if (effectiveExcessWriteOff.gt(0)) {
        await createDocWriteOffInTransaction(t, {
          counterpartyId: counterparty.id,
          book: "RECEIVABLE",
          amount: effectiveExcessWriteOff,
          actorId: input.createdById,
          date: payment.date,
          purchaseId: linkedPurchase.id,
          paymentId: payment.id,
          reason: `Overpayment excess waived on ${linkedPurchase.invoiceNumber}`,
        });
      }
      const priorApplied = Decimal.max(
        0,
        priorLinkedPaid.minus(linkedPurchase.excessCredit || 0).minus(priorWaivedExcess),
      )
        .plus(linkedPurchase.creditUsed || 0)
        .plus(linkedPurchase.writeOffAmount || 0);
      const remainingDue = Decimal.max(0, new Decimal(linkedPurchase.totalAmount || 0).minus(priorApplied));
      const excess = Decimal.max(
        0,
        amountDec.minus(remainingDue).minus(effectiveExcessWriteOff),
      ).toDecimalPlaces(2);
      if (excess.gt(0.009)) {
        linkedPurchase.excessCredit = new Decimal(linkedPurchase.excessCredit || 0).plus(excess).toFixed(2);
        await linkedPurchase.save({ transaction: t });
        await addOverpaymentCreditInTransaction(t, {
          counterpartyId: counterparty.id,
          creditBook: input.linkedCreditBook ?? "VENDOR",
          amount: excess,
          actorId: input.createdById,
          purchaseId: linkedPurchase.id,
          paymentId: payment.id,
          reference: linkedPurchase.invoiceNumber,
          description: `Overpayment vendor credit — ${linkedPurchase.invoiceNumber}`,
        });
      }
    } else if (!input.linkedSaleId && !input.linkedPurchaseId && !input.referenceNumber?.startsWith("EX-")) {
      if (input.type === "PAYMENT_RECEIVED") {
        const vendorCreditAvail = new Decimal(counterparty.vendorCreditBalance || 0);
        if (
          vendorCreditAvail.gt(0) &&
          priorCustomerOpen.lte(0.009) &&
          (counterparty.type === "SUPPLIER" || priorVendorOpen.lte(0.009))
        ) {
          const refundAmt = Decimal.min(amountDec, vendorCreditAvail).toDecimalPlaces(2);
          if (refundAmt.gt(0.009)) {
            await deductPartyCreditOnPayoutInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "VENDOR",
              amount: refundAmt,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Vendor credit refund received — ${payment.paymentNumber}`,
            });
          }
          const remainder = amountDec.minus(refundAmt).toDecimalPlaces(2);
          if (remainder.gt(0.009) && counterparty.type !== "SUPPLIER") {
            await addOverpaymentCreditInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "CUSTOMER",
              amount: remainder,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Advance store credit — ${payment.paymentNumber}`,
            });
          }
        } else {
          const excess = Decimal.max(0, amountDec.minus(priorCustomerOpen)).toDecimalPlaces(2);
          if (excess.gt(0.009)) {
            await addOverpaymentCreditInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "CUSTOMER",
              amount: excess,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Overpayment / advance store credit — ${payment.paymentNumber}`,
            });
          }
        }
      } else if (input.type === "PAYMENT_MADE") {
        const storeCreditAvail = new Decimal(counterparty.storeCreditBalance || 0);
        if (
          storeCreditAvail.gt(0) &&
          priorVendorOpen.lte(0.009) &&
          (counterparty.type === "CUSTOMER" || priorCustomerOpen.lte(0.009))
        ) {
          const payoutAmt = Decimal.min(amountDec, storeCreditAvail).toDecimalPlaces(2);
          if (payoutAmt.gt(0.009)) {
            await deductPartyCreditOnPayoutInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "CUSTOMER",
              amount: payoutAmt,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Store credit refund paid — ${payment.paymentNumber}`,
            });
          }
          const remainder = amountDec.minus(payoutAmt).toDecimalPlaces(2);
          if (remainder.gt(0.009) && counterparty.type !== "CUSTOMER") {
            await addOverpaymentCreditInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "VENDOR",
              amount: remainder,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Advance vendor credit — ${payment.paymentNumber}`,
            });
          }
        } else {
          const excess = Decimal.max(0, amountDec.minus(priorVendorOpen)).toDecimalPlaces(2);
          if (excess.gt(0.009)) {
            await addOverpaymentCreditInTransaction(t, {
              counterpartyId: counterparty.id,
              creditBook: "VENDOR",
              amount: excess,
              actorId: input.createdById,
              paymentId: payment.id,
              reference: payment.paymentNumber,
              description: `Overpayment / advance vendor credit — ${payment.paymentNumber}`,
            });
          }
        }
      }
    }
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
  correcting = false,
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
      const posting = correcting ? await BankLedger.findOne({
        where: { paymentId: payment.id, entryType: "POSTING" },
        transaction: t,
      }) : null;
      if (!correcting || posting) {
        const direction = posting?.direction ?? (payment.type === "PAYMENT_RECEIVED" ? "CREDIT" : "DEBIT");
        await BankLedger.create(
          {
            bankAccountId: posting?.bankAccountId ?? payment.bankAccountId,
            paymentId: payment.id,
            entryType: "REVERSAL",
            direction: direction === "CREDIT" ? "DEBIT" : "CREDIT",
            amount: posting?.amount ?? payment.amount,
            entryDate: posting?.entryDate ?? now,
          },
          { transaction: t },
        );
      }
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
  if (!linkedPurchaseId && !linkedSaleId) return;
  await ensurePartyCreditSchema();
  if (linkedPurchaseId) {
    const purchase = await Purchase.findByPk(linkedPurchaseId, {
      attributes: ["id", "totalAmount", "paymentDone", "creditUsed", "excessCredit", "writeOffAmount"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (purchase) {
      const rows = await Payment.findAll({
        where: { linkedPurchaseId, status: "POSTED" },
        attributes: ["amount"],
        transaction: t,
      });
      const waived = await sumDocWaivedExcess(
        { purchaseId: linkedPurchaseId, book: "RECEIVABLE" },
        t,
      );
      const paid = rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
      const applied = Decimal.max(0, paid.minus(purchase.excessCredit || 0).minus(waived))
        .plus(purchase.creditUsed || 0)
        .plus(purchase.writeOffAmount || 0);
      const total = new Decimal(purchase.totalAmount || 0);
      const paymentDone = total.lte(0) ? applied.gt(0) : applied.plus(0.009).gte(total);
      if (purchase.paymentDone !== paymentDone) {
        purchase.paymentDone = paymentDone;
        await purchase.save({ transaction: t });
      }
    }
  }
  if (linkedSaleId) {
    const sale = await Sale.findByPk(linkedSaleId, {
      attributes: ["id", "totalAmount", "paymentDone", "creditUsed", "excessCredit", "writeOffAmount"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (sale) {
      const rows = await Payment.findAll({
        where: { linkedSaleId, status: "POSTED" },
        attributes: ["amount"],
        transaction: t,
      });
      const waived = await sumDocWaivedExcess({ saleId: linkedSaleId, book: "PAYABLE" }, t);
      const paid = rows.reduce((sum, row) => sum.plus(row.amount || 0), new Decimal(0));
      const applied = Decimal.max(0, paid.minus(sale.excessCredit || 0).minus(waived))
        .plus(sale.creditUsed || 0)
        .plus(sale.writeOffAmount || 0);
      const total = new Decimal(sale.totalAmount || 0);
      const paymentDone = total.lte(0) ? applied.gt(0) : applied.plus(0.009).gte(total);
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
export async function editPayment(
  actorId: string,
  actorRole: Role,
  paymentId: string,
  expectedUpdatedAt: Date,
  reason: string,
  input: Omit<CreatePaymentInput, "createdById" | "skipCreditTracking" | "linkedCreditBook">,
) {
  if (actorRole !== "ADMIN") throw new UnauthorizedError("edit posted payments");
  if (reason.trim().length < 3 || reason.trim().length > 180) {
    throw new Error("Enter a reason between 3 and 180 characters.");
  }
  const amount = new Decimal(input.amount).toDecimalPlaces(2);
  if (!amount.isFinite() || amount.lte(0)) throw new Error("Payment amount must be greater than zero.");
  if (input.paymentMode === "CASH" && input.cashDenominations &&
      !calculateCashDenominationsTotal(input.cashDenominations).eq(amount)) {
    throw new Error("Physical cash denominations must match the payment amount.");
  }

  const replacementInput = { ...input, amount: amount.toFixed(2), createdById: actorId };
  await ensurePaymentPostingSchema(replacementInput);
  return runTransaction(async (t) => {
    const original = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!original || original.status !== "POSTED") throw new Error("Only posted vouchers can be edited.");
    const currentTime = original.updatedAt.getTime();
    const expectedTime = expectedUpdatedAt.getTime();
    const sameVersion = currentTime === expectedTime ||
      Math.floor(currentTime / 1000) === Math.floor(expectedTime / 1000);
    if (!sameVersion) {
      throw new Error("This voucher has changed. Reopen it before saving.");
    }
    const kind = original.voucherKind || VOUCHER_KIND.PARTY;
    if ((input.voucherKind || VOUCHER_KIND.PARTY) !== kind) {
      throw new Error("The voucher category must stay the same when editing.");
    }

    const date = input.date ? new Date(input.date) : original.date;
    if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid payment date.");
    const referenceNumber = input.referenceNumber?.trim() || null;
    const fromExchange = original.referenceNumber?.startsWith("EX-");
    if (referenceNumber !== original.referenceNumber && (fromExchange || referenceNumber?.startsWith("EX-"))) {
      throw new Error("Exchange references are managed by the Exchange voucher.");
    }
    const nextWriteOff = new Decimal(input.writeOffAmount || 0).toDecimalPlaces(2);
    const originalTotalWriteOff = new Decimal(original.writeOffAmount || 0)
      .plus(original.excessWriteOffAmount || 0)
      .toDecimalPlaces(2);
    const financialChange =
      input.type !== original.type ||
      (input.counterpartyId || null) !== original.counterpartyId ||
      !amount.eq(original.amount) ||
      !nextWriteOff.eq(originalTotalWriteOff) ||
      shopCalendarDay(date) !== shopCalendarDay(new Date(original.date)) ||
      input.paymentMode !== original.paymentMode ||
      (input.bankAccountId || null) !== original.bankAccountId ||
      (input.linkedPurchaseId || null) !== original.linkedPurchaseId ||
      (input.linkedSaleId || null) !== original.linkedSaleId;

    const before = original.toJSON();
    if (!financialChange) {
      const isExpense = kind === VOUCHER_KIND.SHOP_EXPENSE;
      const expenseCategory = input.expenseCategory?.trim() || null;
      const expenseSubcategory = input.expenseSubcategory?.trim() || null;
      if (isExpense && !findShopExpensePreset(expenseCategory)) {
        throw new Error("Select an expense category.");
      }
      original.set({
        referenceNumber,
        notes: input.notes?.trim() || null,
        cashDenominations: input.paymentMode === "CASH" ? input.cashDenominations ?? null : null,
        ...(isExpense && {
          expenseCategory,
          expenseSubcategory,
          partyName: shopExpensePartyLabel(expenseCategory!, expenseSubcategory),
        }),
      });
      if (original.changed()) {
        await original.save({ transaction: t });
        await AuditLog.create({
          action: "UPDATE",
          entityType: "PAYMENT",
          entityId: original.id,
          actorId,
          prevState: before,
          nextState: original.toJSON(),
          description: `Payment ${original.paymentNumber} edited: ${reason.trim()}`,
        }, { transaction: t });
      }
      return { paymentNumber: original.paymentNumber, replaced: false };
    }

    if (fromExchange) throw new Error("Correct the payment from its Exchange voucher.");
    if (await PartySettlement.findOne({
      where: { linkedPaymentId: original.id },
      attributes: ["id"],
      transaction: t,
    })) {
      throw new Error("Correct the payment from its party settlement.");
    }
    await validateEditedPaymentLinks(t, input, kind);

    const keepsInvoice = original.counterpartyId === input.counterpartyId &&
      ((original.linkedSaleId && original.linkedSaleId === input.linkedSaleId) ||
        (original.linkedPurchaseId && original.linkedPurchaseId === input.linkedPurchaseId));
    const originalCredit = keepsInvoice
      ? await PartyCreditEntry.findOne({
          where: { paymentId: original.id, entryType: "OVERPAYMENT" },
          attributes: ["creditBook"],
          order: [["createdAt", "DESC"]],
          transaction: t,
        })
      : null;
    const previousPurchaseId = original.linkedPurchaseId;
    const previousSaleId = original.linkedSaleId;
    await reversePaymentInTransaction(t, original, actorId, `Rewrite posting: ${reason.trim()}`, true);
    const rewritten = await createPaymentInTransaction(t, {
      ...replacementInput,
      date,
      linkedCreditBook: originalCredit?.creditBook,
    });
    const rewrittenBankCount = await BankLedger.count({
      where: { paymentId: rewritten.id },
      transaction: t,
    });
    if (rewrittenBankCount > 0) {
      // Remove the net-zero posting/reversal pair on original.id before promoting the replacement bank row.
      await BankLedger.destroy({
        where: { paymentId: original.id },
        transaction: t,
      });
    }
    await BankLedger.update(
      { paymentId: original.id },
      { where: { paymentId: rewritten.id }, transaction: t },
    );
    await PartyCreditEntry.update(
      { paymentId: original.id },
      { where: { paymentId: rewritten.id }, transaction: t },
    );
    await PartyWriteOff.update(
      { paymentId: original.id },
      { where: { paymentId: rewritten.id }, transaction: t },
    );
    const posted = {
      type: rewritten.type,
      counterpartyId: rewritten.counterpartyId,
      partyName: rewritten.partyName,
      date: rewritten.date,
      amount: rewritten.amount,
      paymentMode: rewritten.paymentMode,
      bankAccountId: rewritten.bankAccountId,
      referenceNumber: rewritten.referenceNumber,
      linkedPurchaseId: rewritten.linkedPurchaseId,
      linkedSaleId: rewritten.linkedSaleId,
      writeOffAmount: rewritten.writeOffAmount,
      excessWriteOffAmount: rewritten.excessWriteOffAmount,
      cashDenominations: rewritten.cashDenominations,
      voucherKind: rewritten.voucherKind,
      expenseCategory: rewritten.expenseCategory,
      expenseSubcategory: rewritten.expenseSubcategory,
      notes: rewritten.notes,
    };
    await rewritten.destroy({ transaction: t });
    await original.update({
      ...posted,
      status: "POSTED",
      cancelledAt: null,
      cancelledById: null,
      cancelReason: null,
    }, { transaction: t });
    await refreshInvoicePaymentDoneFlag(
      t,
      previousPurchaseId === original.linkedPurchaseId ? original.linkedPurchaseId : previousPurchaseId,
      previousSaleId === original.linkedSaleId ? original.linkedSaleId : previousSaleId,
    );
    await refreshInvoicePaymentDoneFlag(t, original.linkedPurchaseId, original.linkedSaleId);
    await AuditLog.create({
      action: "UPDATE",
      entityType: "PAYMENT",
      entityId: original.id,
      actorId,
      prevState: before,
      nextState: original.toJSON(),
      description: `Payment ${original.paymentNumber} posting rewritten: ${reason.trim()}`,
    }, { transaction: t });
    return { paymentNumber: original.paymentNumber, replaced: false };
  });
}

async function validateEditedPaymentLinks(
  t: Transaction,
  input: Omit<CreatePaymentInput, "createdById">,
  kind: string,
) {
  if (kind !== VOUCHER_KIND.PARTY && (input.linkedSaleId || input.linkedPurchaseId)) {
    throw new Error("Only party payments can link to an invoice.");
  }
  if ((input.linkedSaleId && input.type !== "PAYMENT_RECEIVED") ||
      (input.linkedPurchaseId && input.type !== "PAYMENT_MADE")) {
    throw new Error("Link a receipt to a sale or a payment to a purchase.");
  }
  const link = input.linkedSaleId
    ? await Sale.findByPk(input.linkedSaleId, { transaction: t, lock: t.LOCK.UPDATE })
    : input.linkedPurchaseId
      ? await Purchase.findByPk(input.linkedPurchaseId, { transaction: t, lock: t.LOCK.UPDATE })
      : null;
  if ((input.linkedSaleId || input.linkedPurchaseId) &&
      (!link || link.status === "CANCELLED" || link.counterpartyId !== input.counterpartyId)) {
    throw new Error("Select an invoice for the selected party.");
  }
  if (kind === VOUCHER_KIND.CAPITAL_IN || kind === VOUCHER_KIND.CAPITAL_OUT) {
    const party = input.counterpartyId
      ? await Counterparty.findByPk(input.counterpartyId, { transaction: t })
      : null;
    const role = String(party?.vendorType || "").toUpperCase();
    if (!["OWNER", "PARTNER"].includes(role)) throw new Error("Select an owner or partner party.");
  }
}

export async function cancelPayment(
  paymentId: string,
  cancelledById: string,
  reason: string
): Promise<Payment> {
  if (!reason || !reason.trim()) {
    throw new Error("Cancellation reason is mandatory");
  }

  await ensurePaymentSchema();
  await ensurePartyCreditSchema();

  return await runTransaction(async (t) => {
    const payment = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!payment) throw new Error("Payment record not found");
    const settlement = await PartySettlement.findOne({
      where: { linkedPaymentId: payment.id, status: "POSTED" },
      attributes: ["settlementNumber"],
      transaction: t,
    });
    if (settlement) {
      throw new Error(`Delete and reverse settlement ${settlement.settlementNumber} from the Settlements register.`);
    }

    return reversePaymentInTransaction(t, payment, cancelledById, reason);
  });
}

async function reversePaymentInTransaction(
  t: Transaction,
  payment: Payment,
  cancelledById: string,
  reason: string,
  correction = false,
): Promise<Payment> {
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
  if (payment.bankAccountId) {
    const existingReversal = correction
      ? await BankLedger.findOne({
          where: { paymentId: payment.id, entryType: "REVERSAL" },
          attributes: ["id"],
          transaction: t,
        })
      : null;
    const posting = await BankLedger.findOne({
      where: { paymentId: payment.id, entryType: "POSTING" },
      order: [["createdAt", "DESC"]],
      transaction: t,
    });
    if ((!correction || posting) && !existingReversal) {
      const direction = posting?.direction ?? (payment.type === "PAYMENT_RECEIVED" ? "CREDIT" : "DEBIT");
      await BankLedger.create({
        bankAccountId: posting?.bankAccountId ?? payment.bankAccountId,
        paymentId: payment.id,
        entryType: "REVERSAL",
        direction: direction === "CREDIT" ? "DEBIT" : "CREDIT",
        amount: posting?.amount ?? payment.amount,
        entryDate: posting?.entryDate ?? now,
      }, { transaction: t });
    }
  }

  const paymentWriteOff = new Decimal(payment.writeOffAmount || 0).toDecimalPlaces(2);
  await reverseWriteOffsForWhereInTransaction(t, { paymentId: payment.id }, cancelledById, reason);

  // Reconcile store/vendor credit and bill-wise write-off tied to this payment
  if (payment.linkedSaleId && payment.counterpartyId) {
    const sale = await Sale.findByPk(payment.linkedSaleId, { transaction: t, lock: t.LOCK.UPDATE });
    if (sale) {
      if (paymentWriteOff.gt(0)) {
        sale.writeOffAmount = Decimal.max(
          0,
          new Decimal(sale.writeOffAmount || 0).minus(paymentWriteOff),
        ).toFixed(2);
        await sale.save({ transaction: t });
      }
      const waivedOnDoc = await sumDocWaivedExcess({ saleId: sale.id, book: "PAYABLE" }, t);
      const prevExcess = new Decimal(sale.excessCredit || 0).toDecimalPlaces(2);
      const remaining = await sumLinkedPayments({ saleId: sale.id }, t);
      const rawSettled = remaining
        .minus(waivedOnDoc)
        .plus(sale.creditUsed || 0)
        .plus(sale.writeOffAmount || 0);
      const nextExcess = Decimal.max(0, rawSettled.minus(sale.totalAmount || 0)).toDecimalPlaces(2);
      const delta = prevExcess.minus(nextExcess).toDecimalPlaces(2);
      if (delta.gt(0.009)) {
        await deductLinkedCreditForReversal(t, {
          counterpartyId: payment.counterpartyId,
          creditBook: "CUSTOMER",
          amount: delta,
          actorId: cancelledById,
          saleId: sale.id,
          paymentId: payment.id,
          reference: payment.paymentNumber,
        }, correction);
        sale.excessCredit = nextExcess.toFixed(2);
        await sale.save({ transaction: t });
      }
    }
  } else if (payment.linkedPurchaseId && payment.counterpartyId) {
    const purchase = await Purchase.findByPk(payment.linkedPurchaseId, { transaction: t, lock: t.LOCK.UPDATE });
    if (purchase) {
      if (paymentWriteOff.gt(0)) {
        purchase.writeOffAmount = Decimal.max(
          0,
          new Decimal(purchase.writeOffAmount || 0).minus(paymentWriteOff),
        ).toFixed(2);
        await purchase.save({ transaction: t });
      }
      const waivedOnDoc = await sumDocWaivedExcess({ purchaseId: purchase.id, book: "RECEIVABLE" }, t);
      const prevExcess = new Decimal(purchase.excessCredit || 0).toDecimalPlaces(2);
      const remaining = await sumLinkedPayments({ purchaseId: purchase.id }, t);
      const rawSettled = remaining
        .minus(waivedOnDoc)
        .plus(purchase.creditUsed || 0)
        .plus(purchase.writeOffAmount || 0);
      const nextExcess = Decimal.max(0, rawSettled.minus(purchase.totalAmount || 0)).toDecimalPlaces(2);
      const delta = prevExcess.minus(nextExcess).toDecimalPlaces(2);
      if (delta.gt(0.009)) {
        await deductLinkedCreditForReversal(t, {
          counterpartyId: payment.counterpartyId,
          creditBook: "VENDOR",
          amount: delta,
          actorId: cancelledById,
          purchaseId: purchase.id,
          paymentId: payment.id,
          reference: payment.paymentNumber,
        }, correction);
        purchase.excessCredit = nextExcess.toFixed(2);
        await purchase.save({ transaction: t });
      }
    }
  } else if (payment.referenceNumber?.startsWith("EX-") && payment.counterpartyId) {
    const exchangeId = payment.referenceNumber.slice(3);
    const entry = await ExchangeEntry.findByPk(exchangeId, {
      attributes: ["id", "sellReceipt", "purchaseReceipt", "creditUsed", "excessCredit"],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (entry) {
      const sell = new Decimal(entry.sellReceipt || 0);
      const pur = new Decimal(entry.purchaseReceipt || 0);
      const netDue = sell.gt(0) && pur.gt(0) ? sell.minus(pur).abs() : sell.gt(0) ? sell : pur;
      const creditBook: PartyCreditBook = payment.type === "PAYMENT_MADE" ? "VENDOR" : "CUSTOMER";
      const prevExcess = new Decimal(entry.excessCredit || 0).toDecimalPlaces(2);
      const rows = await Payment.findAll({
        where: { referenceNumber: payment.referenceNumber, status: "POSTED" },
        attributes: ["amount"],
        transaction: t,
      });
      const remaining = rows.reduce((s, r) => s.plus(r.amount || 0), new Decimal(0));
      const rawSettled = remaining.plus(entry.creditUsed || 0);
      const nextExcess = Decimal.max(0, rawSettled.minus(netDue)).toDecimalPlaces(2);
      const delta = prevExcess.minus(nextExcess).toDecimalPlaces(2);
      if (delta.gt(0.009)) {
        await deductPartyCreditForReversal(t, {
          counterpartyId: payment.counterpartyId,
          creditBook,
          amount: delta,
          actorId: cancelledById,
          exchangeId: entry.id,
          paymentId: payment.id,
          reference: payment.paymentNumber,
        });
        entry.excessCredit = nextExcess.toFixed(2);
        await entry.save({ transaction: t });
      }
    }
  } else if (!payment.voucherKind || payment.voucherKind === VOUCHER_KIND.PARTY) {
    await reverseCreditForWhereInTransaction(t, {
      where: { paymentId: payment.id },
      actorId: cancelledById,
      paymentId: payment.id,
      reference: payment.paymentNumber,
      reason,
    });
  }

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
}

async function deductLinkedCreditForReversal(
  t: Transaction,
  opts: Parameters<typeof deductPartyCreditForReversal>[1],
  correction: boolean,
) {
  if (!correction) return deductPartyCreditForReversal(t, opts);
  const entries = await PartyCreditEntry.findAll({
    where: {
      counterpartyId: opts.counterpartyId,
      ...(opts.saleId ? { saleId: opts.saleId } : { purchaseId: opts.purchaseId }),
      entryType: { [Op.in]: ["OVERPAYMENT", "REVERSAL"] },
    },
    attributes: ["creditBook", "amount", "paymentId", "entryType"],
    order: [["createdAt", "DESC"]],
    transaction: t,
  });
  const originalBook = entries.find((entry) =>
    entry.paymentId === opts.paymentId && entry.entryType === "OVERPAYMENT",
  )?.creditBook ?? opts.creditBook;
  const otherBook = originalBook === "CUSTOMER" ? "VENDOR" : "CUSTOMER";
  let remaining = opts.amount;
  for (const creditBook of [originalBook, otherBook] as const) {
    const recorded = entries
      .filter((entry) => entry.creditBook === creditBook)
      .reduce((sum, entry) => sum.plus(entry.amount), new Decimal(0));
    const amount = Decimal.min(remaining, Decimal.max(0, recorded));
    if (amount.gt(0)) {
      await deductPartyCreditForReversal(t, { ...opts, amount, creditBook });
      remaining = remaining.minus(amount);
    }
  }
  if (remaining.gt(0)) await deductPartyCreditForReversal(t, { ...opts, amount: remaining });
}

async function deductPartyCreditForReversal(
  t: Transaction,
  opts: {
    counterpartyId: string;
    creditBook: PartyCreditBook;
    amount: Decimal;
    actorId: string;
    saleId?: string | null;
    purchaseId?: string | null;
    exchangeId?: string | null;
    paymentId?: string | null;
    reference: string;
  },
) {
  const label = opts.creditBook === "CUSTOMER" ? "store credit" : "vendor credit";
  try {
    await deductPartyCreditOnPayoutInTransaction(t, {
      counterpartyId: opts.counterpartyId,
      creditBook: opts.creditBook,
      amount: opts.amount,
      actorId: opts.actorId,
      paymentId: opts.paymentId || opts.reference,
      saleId: opts.saleId ?? null,
      purchaseId: opts.purchaseId ?? null,
      exchangeId: opts.exchangeId ?? null,
      entryType: "REVERSAL",
      reference: opts.reference,
      description: `Reversal of ${label} (${opts.reference})`,
    });
  } catch {
    throw new Error(
      `Cannot cancel payment ${opts.reference}: ₹${opts.amount.toFixed(2)} ${label} from this payment has already been used on another transaction.`,
    );
  }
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
    if (filters.dateFrom) where.date[Op.gte] = shopDayStart(filters.dateFrom);
    if (filters.dateTo) where.date[Op.lte] = shopDayEnd(filters.dateTo);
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
  await ensurePartyCreditSchema();
  const counterparty = await Counterparty.findByPk(counterpartyId);
  if (!counterparty) {
    throw new Error("Counterparty not found");
  }

  // 1. Fetch all POSTED purchases for supplier
  const purchases = await Purchase.findAll({
    where: { counterpartyId, status: "POSTED" },
    attributes: [
      "id",
      "invoiceNumber",
      "date",
      "totalAmount",
      "writeOffAmount",
      "status",
      "weightGrams",
      "ratePerGram",
      "paymentMode",
    ],
    include: [
      { model: Metal, as: "metal", attributes: ["name"] },
      { model: Purity, as: "purity", attributes: ["label"] },
    ],
    order: [["date", "ASC"]],
  });

  // 2. Fetch all POSTED sales for customer
  const sales = await Sale.findAll({
    where: { counterpartyId, status: "POSTED" },
    attributes: [
      "id",
      "invoiceNumber",
      "date",
      "totalAmount",
      "writeOffAmount",
      "status",
      "weightGrams",
      "ratePerGram",
      "paymentMode",
    ],
    include: [
      { model: Metal, as: "metal", attributes: ["name"] },
      { model: Purity, as: "purity", attributes: ["label"] },
    ],
    order: [["date", "ASC"]],
  });

  // 2b. Fetch all POSTED write-offs
  const writeOffs = await PartyWriteOff.findAll({
    where: { counterpartyId, status: "POSTED" },
    order: [["date", "ASC"]],
  });

  // 3. Fetch all POSTED payments made to supplier (includes drawings / expense-linked party pays)
  const paymentsMade = await Payment.findAll({
    where: { counterpartyId, type: "PAYMENT_MADE", status: "POSTED" },
    attributes: [
      "id",
      "paymentNumber",
      "date",
      "amount",
      "status",
      "voucherKind",
      "paymentMode",
      "linkedPurchaseId",
      "linkedSaleId",
    ],
    include: [{ model: BankAccount, as: "bankAccount", attributes: ["accountName", "bankName"] }],
    order: [["date", "ASC"]],
  });

  // 4. Fetch all POSTED payments received from customer (includes capital introduction)
  const paymentsReceived = await Payment.findAll({
    where: { counterpartyId, type: "PAYMENT_RECEIVED", status: "POSTED" },
    attributes: [
      "id",
      "paymentNumber",
      "date",
      "amount",
      "status",
      "voucherKind",
      "paymentMode",
      "linkedPurchaseId",
      "linkedSaleId",
    ],
    include: [{ model: BankAccount, as: "bankAccount", attributes: ["accountName", "bankName"] }],
    order: [["date", "ASC"]],
  });

  // Computations
  let totalPurchasesAmount = new Decimal(0);
  let totalPurchasesWriteOff = new Decimal(0);
  purchases.forEach((p) => {
    totalPurchasesAmount = totalPurchasesAmount.plus(new Decimal(p.totalAmount.toString()));
    totalPurchasesWriteOff = totalPurchasesWriteOff.plus(new Decimal(p.writeOffAmount || 0));
  });

  let totalSalesAmount = new Decimal(0);
  let totalSalesWriteOff = new Decimal(0);
  sales.forEach((s) => {
    totalSalesAmount = totalSalesAmount.plus(new Decimal(s.totalAmount.toString()));
    totalSalesWriteOff = totalSalesWriteOff.plus(new Decimal(s.writeOffAmount || 0));
  });

  let standaloneReceivableWriteOff = new Decimal(0);
  let standalonePayableWriteOff = new Decimal(0);
  writeOffs.forEach((w) => {
    const amt = new Decimal(w.amount || 0);
    if (w.book === "RECEIVABLE") standaloneReceivableWriteOff = standaloneReceivableWriteOff.plus(amt);
    if (w.book === "PAYABLE") standalonePayableWriteOff = standalonePayableWriteOff.plus(amt);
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
  const supplierPayableOutstanding = totalPurchasesAmount
    .minus(totalPurchasesWriteOff)
    .minus(standalonePayableWriteOff)
    .minus(totalPaymentsMade)
    .plus(openingCredit);
  const customerReceivableOutstanding = totalSalesAmount
    .minus(totalSalesWriteOff)
    .minus(standaloneReceivableWriteOff)
    .minus(totalPaymentsReceived)
    .plus(openingDebit);

  // Net: (Sales + Payments Made) - (Purchases + Payments Received) adjusted for write-offs
  const netOutstanding = customerReceivableOutstanding.minus(supplierPayableOutstanding);

  const blankDetail = {
    metal: null as string | null,
    weightGrams: null as string | null,
    ratePerGram: null as string | null,
    cashAmount: null as string | null,
    bankAmount: null as string | null,
    mode: null as string | null,
  };

  function moneyFixed(value: Decimal) {
    return value.gt(0) ? value.toFixed(2) : null;
  }

  function isCashMode(mode: string | null | undefined) {
    return String(mode || "").toUpperCase() === "CASH";
  }

  function modeLabel(mode: string | null | undefined) {
    const value = String(mode || "").toUpperCase();
    if (!value) return null;
    if (value === "CASH") return "Cash";
    if (value === "OTHER") return "Cash + Bank";
    if (value === "UPI") return "UPI";
    if (value === "BANK_TRANSFER" || value === "RTGS_NEFT" || value === "CHEQUE" || value === "CARD") {
      return "Bank";
    }
    return value.replace(/_/g, " ");
  }

  function ledgerTypeLabel(type: string) {
    if (type === "OPENING") return "Opening";
    if (type === "PURCHASE") return "Purchase";
    if (type === "SALE") return "Sale";
    if (type === "PAYMENT_MADE") return "Money Paid";
    if (type === "PAYMENT_RECEIVED") return "Money Received";
    if (type === "CAPITAL_IN") return "Capital In";
    if (type === "CAPITAL_OUT") return "Drawing";
    if (type === "WRITE_OFF") return "Write-off";
    return type.replace(/_/g, " ");
  }

  const invoiceMoney = new Map<string, { cash: Decimal; bank: Decimal }>();
  function addInvoiceMoney(id: string | null | undefined, mode: string | null | undefined, amount: Decimal) {
    if (!id) return;
    const current = invoiceMoney.get(id) || { cash: new Decimal(0), bank: new Decimal(0) };
    if (isCashMode(mode)) current.cash = current.cash.plus(amount);
    else current.bank = current.bank.plus(amount);
    invoiceMoney.set(id, current);
  }
  for (const payment of [...paymentsMade, ...paymentsReceived]) {
    const paid = new Decimal(payment.amount.toString());
    addInvoiceMoney(payment.linkedPurchaseId, payment.paymentMode, paid);
    addInvoiceMoney(payment.linkedSaleId, payment.paymentMode, paid);
  }

  function metalLabel(row: Purchase | Sale) {
    const named = row as Purchase & {
      metal?: { name?: string } | null;
      purity?: { label?: string } | null;
    };
    const label = [named.metal?.name, named.purity?.label].filter(Boolean).join(" · ");
    return label || null;
  }

  function invoiceSettlement(id: string, fallbackMode: string | null | undefined) {
    const split = invoiceMoney.get(id);
    const cash = split?.cash || new Decimal(0);
    const bank = split?.bank || new Decimal(0);
    let mode = modeLabel(fallbackMode);
    if (cash.gt(0) && bank.gt(0)) mode = "Cash + Bank";
    else if (cash.gt(0)) mode = "Cash";
    else if (bank.gt(0)) mode = "Bank";
    return {
      cashAmount: moneyFixed(cash),
      bankAmount: moneyFixed(bank),
      mode,
    };
  }

  function paymentSettlement(payment: (typeof paymentsMade)[number]) {
    const paid = new Decimal(payment.amount.toString());
    const cash = isCashMode(payment.paymentMode);
    const account = (payment as Payment & {
      bankAccount?: { accountName?: string | null; bankName?: string | null } | null;
    }).bankAccount;
    const bankName = account?.accountName || account?.bankName || null;
    const label = modeLabel(payment.paymentMode);
    return {
      cashAmount: cash ? paid.toFixed(2) : null,
      bankAmount: cash ? null : paid.toFixed(2),
      mode: !cash && bankName ? `${label} · ${bankName}` : label,
    };
  }

  // Combine chronological history (opening first in list when present)
  const recentTransactions: PartyOutstandingSummary["recentTransactions"] = [];

  if (!openingDebit.isZero() || !openingCredit.isZero()) {
    const openingKey = shopDayKey(counterparty.openingBalanceDate);
    const openingDate = openingKey ? shopDayStart(openingKey) : new Date(0);
    recentTransactions.push({
      id: `opening-${counterparty.id}`,
      date: openingDate,
      type: "OPENING",
      typeLabel: ledgerTypeLabel("OPENING"),
      reference: "Opening Balance",
      amount: openingDebit.minus(openingCredit),
      status: "OPENING",
      ...blankDetail,
    });
  }

  purchases.forEach((p) => {
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type: "PURCHASE",
      typeLabel: ledgerTypeLabel("PURCHASE"),
      reference: p.invoiceNumber,
      amount: new Decimal(p.totalAmount.toString()),
      status: p.status,
      metal: metalLabel(p),
      weightGrams: p.weightGrams != null ? String(p.weightGrams) : null,
      ratePerGram: p.ratePerGram != null ? String(p.ratePerGram) : null,
      ...invoiceSettlement(p.id, p.paymentMode),
    });
    const invWriteOff = new Decimal(p.writeOffAmount || 0);
    if (invWriteOff.gt(0)) {
      recentTransactions.push({
        id: `purchase-writeoff-${p.id}`,
        date: p.date,
        type: "WRITE_OFF",
        typeLabel: ledgerTypeLabel("WRITE_OFF"),
        reference: `${p.invoiceNumber} · Bill write-off`,
        amount: invWriteOff,
        status: "POSTED",
        ...blankDetail,
      });
    }
  });

  sales.forEach((s) => {
    recentTransactions.push({
      id: s.id,
      date: s.date,
      type: "SALE",
      typeLabel: ledgerTypeLabel("SALE"),
      reference: s.invoiceNumber,
      amount: new Decimal(s.totalAmount.toString()),
      status: s.status,
      metal: metalLabel(s),
      weightGrams: s.weightGrams != null ? String(s.weightGrams) : null,
      ratePerGram: s.ratePerGram != null ? String(s.ratePerGram) : null,
      ...invoiceSettlement(s.id, s.paymentMode),
    });
    const invWriteOff = new Decimal(s.writeOffAmount || 0);
    if (invWriteOff.gt(0)) {
      recentTransactions.push({
        id: `sale-writeoff-${s.id}`,
        date: s.date,
        type: "WRITE_OFF",
        typeLabel: ledgerTypeLabel("WRITE_OFF"),
        reference: `${s.invoiceNumber} · Bill write-off`,
        amount: invWriteOff,
        status: "POSTED",
        ...blankDetail,
      });
    }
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
    const type = paymentLedgerType(p.voucherKind, "PAYMENT_MADE");
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type,
      typeLabel: ledgerTypeLabel(type),
      reference: p.paymentNumber,
      amount: new Decimal(p.amount.toString()),
      status: p.status,
      metal: null,
      weightGrams: null,
      ratePerGram: null,
      ...paymentSettlement(p),
    });
  });

  paymentsReceived.forEach((p) => {
    const type = paymentLedgerType(p.voucherKind, "PAYMENT_RECEIVED");
    recentTransactions.push({
      id: p.id,
      date: p.date,
      type,
      typeLabel: ledgerTypeLabel(type),
      reference: p.paymentNumber,
      amount: new Decimal(p.amount.toString()),
      status: p.status,
      metal: null,
      weightGrams: null,
      ratePerGram: null,
      ...paymentSettlement(p),
    });
  });

  writeOffs.forEach((w) => {
    recentTransactions.push({
      id: w.id,
      date: w.date,
      type: "WRITE_OFF",
      typeLabel: ledgerTypeLabel("WRITE_OFF"),
      reference: `${w.writeOffNumber} · ${w.book.replace(/_/g, " ")}${w.reason ? ` (${w.reason})` : ""}`,
      amount: new Decimal(w.amount.toString()),
      status: w.status,
      ...blankDetail,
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
    storeCreditBalance: new Decimal(counterparty.storeCreditBalance || 0),
    vendorCreditBalance: new Decimal(counterparty.vendorCreditBalance || 0),
    recentTransactions,
  };
}
