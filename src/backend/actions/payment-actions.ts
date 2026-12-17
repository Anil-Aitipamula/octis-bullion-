"use server";

import { revalidatePath } from "next/cache";
import { requireUser, requireAdmin } from "@/backend/auth/session";
import {
  createPayment,
  cancelPayment,
  editPayment,
  getPaymentsList,
  getPartyOutstanding,
  type PaymentFilterInput,
} from "@/backend/services/payment-service";
import {
  CreatePaymentSchema,
  CancelPaymentSchema,
  EditPaymentSchema,
  SetLedgerOpeningSchema,
} from "@/backend/validations/payment";
import { sanitizeErrorMessage } from "@/shared/utils/errors";
import { serializeForClient } from "@/shared/utils/serialize";
import { saveBankAccount, listBankAccounts, bankLedgerForAccount } from "@/backend/services/bank-account-service";
import {
  getCashLedgerOpening,
  setLedgerOpening,
} from "@/backend/services/ledger-opening-service";

export async function createPaymentAction(formData: unknown) {
  try {
    const user = await requireUser();
    const parsed = CreatePaymentSchema.parse(formData);

    const payment = await createPayment({
      type: parsed.type,
      counterpartyId: parsed.counterpartyId,
      amount: parsed.amount,
      paymentMode: parsed.paymentMode,
      bankAccountId: parsed.bankAccountId,
      date: parsed.date,
      referenceNumber: parsed.referenceNumber,
      linkedPurchaseId: parsed.linkedPurchaseId,
      linkedSaleId: parsed.linkedSaleId,
      writeOffAmount: parsed.writeOffAmount,
      cashDenominations: parsed.cashDenominations,
      notes: parsed.notes,
      voucherKind: parsed.voucherKind,
      expenseCategory: parsed.expenseCategory,
      expenseSubcategory: parsed.expenseSubcategory,
      createdById: user.id,
    });

    for (const path of [
      "/payments", "/sales", "/purchases", "/counterparties", "/customers", "/parties",
      "/outstanding", "/reports/cash-ledger", "/reports/bank-ledger", "/dashboard",
      "/daybook", "/cash-closing",
    ]) {
      revalidatePath(path);
    }
    return { success: true, data: serializeForClient(payment) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to record payment") };
  }
}

export async function saveBankAccountAction(formData: { id?: string; accountName: string; bankName: string; accountReference: string; openingBalance: string; isActive: boolean }) {
  try { await requireAdmin(); const account = await saveBankAccount(formData); revalidatePath("/payments"); revalidatePath("/dashboard"); return { success: true, data: serializeForClient(account) }; }
  catch (err) { return { success: false, error: sanitizeErrorMessage(err, "Failed to save bank account") }; }
}
export async function listBankAccountsAction() { try { await requireUser(); return { success: true, data: serializeForClient(await listBankAccounts(true)) }; } catch (err) { return { success: false, error: sanitizeErrorMessage(err, "Failed to load bank accounts") }; } }
export async function getBankLedgerAction(bankAccountId: string) { try { await requireUser(); return { success: true, data: serializeForClient(await bankLedgerForAccount(bankAccountId)) }; } catch (err) { return { success: false, error: sanitizeErrorMessage(err, "Failed to load bank ledger") }; } }

export async function cancelPaymentAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = CancelPaymentSchema.parse(formData);

    const payment = await cancelPayment(parsed.paymentId, user.id, parsed.reason);

    for (const path of [
      "/payments", "/purchases", "/sales", "/exchanges", "/counterparties", "/customers",
      "/parties", "/outstanding", "/dashboard", "/daybook", "/cash-closing",
      "/reports/cash-ledger", "/reports/bank-ledger", "/reports/pending-invoices",
    ]) revalidatePath(path);
    return { success: true, data: serializeForClient(payment) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to cancel payment") };
  }
}

export async function editPaymentAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const { paymentId, expectedUpdatedAt, reason, voucher } = EditPaymentSchema.parse(formData);
    const result = await editPayment(user.id, user.role, paymentId, expectedUpdatedAt, reason, voucher);
    const { BankAccount, Counterparty, Payment, Purchase, Sale, User } = await import("@/backend/db");
    const refreshed = await Payment.findByPk(paymentId, {
      include: [
        { model: Counterparty, as: "counterparty", attributes: ["id", "name", "phone", "type"] },
        { model: Purchase, as: "purchase", attributes: ["id", "invoiceNumber", "totalAmount", "weightGrams"] },
        { model: Sale, as: "sale", attributes: ["id", "invoiceNumber", "totalAmount", "weightGrams"] },
        { model: User, as: "createdBy", attributes: ["id", "name", "email"] },
        { model: BankAccount, as: "bankAccount", attributes: ["id", "accountName", "bankName", "accountReference"] },
      ],
    });
    for (const path of [
      "/payments", "/sales", "/purchases", "/counterparties", "/customers", "/parties",
      "/outstanding", "/dashboard", "/cash-closing", "/daybook", "/reports/cash-ledger", "/reports/bank-ledger",
    ]) {
      revalidatePath(path);
    }
    return {
      success: true as const,
      ...result,
      data: refreshed ? serializeForClient(refreshed) : null,
    };
  } catch (err: unknown) {
    return { success: false as const, error: sanitizeErrorMessage(err, "Failed to edit payment") };
  }
}

export async function getPaymentsListAction(filters: PaymentFilterInput = {}) {
  try {
    await requireUser();
    const result = await getPaymentsList(filters);
    return { success: true, data: serializeForClient(result) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to load payments") };
  }
}

export async function getPartyOutstandingAction(counterpartyId: string) {
  try {
    await requireUser();
    const result = await getPartyOutstanding(counterpartyId);
    return { success: true, data: serializeForClient(result) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to load party outstanding balance") };
  }
}

export async function getCashLedgerOpeningAction() {
  try {
    await requireUser();
    return { success: true, data: await getCashLedgerOpening() };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to load cash opening") };
  }
}

export async function setLedgerOpeningAction(formData: unknown) {
  try {
    const user = await requireAdmin();
    const parsed = SetLedgerOpeningSchema.parse(formData);
    const result = await setLedgerOpening({
      ledger: parsed.ledger,
      amount: parsed.amount,
      bankAccountId: parsed.bankAccountId,
      counterpartyId: parsed.counterpartyId,
      side: parsed.side,
      asOfDate: parsed.asOfDate,
      actorId: user.id,
    });
    revalidatePath("/payments");
    revalidatePath("/reports/cash-ledger");
    revalidatePath("/reports/bank-ledger");
    revalidatePath("/bank-accounts");
    revalidatePath("/counterparties");
    revalidatePath("/customers");
    revalidatePath("/parties");
    revalidatePath("/outstanding");
    revalidatePath("/dashboard");
    return { success: true, data: serializeForClient(result) };
  } catch (err: unknown) {
    return { success: false, error: sanitizeErrorMessage(err, "Failed to set opening balance") };
  }
}
