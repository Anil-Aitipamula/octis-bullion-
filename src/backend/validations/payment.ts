import { z } from "zod";
import { SHOP_EXPENSE_PRESETS, VOUCHER_KIND } from "@/shared/domain/shop-expense";

const expenseSlugs = SHOP_EXPENSE_PRESETS.map((p) => p.slug) as [string, ...string[]];

export const CreatePaymentSchema = z
  .object({
    type: z.enum(["PAYMENT_MADE", "PAYMENT_RECEIVED"]),
    counterpartyId: z.string().min(1).optional().nullable(),
    amount: z.coerce.number().positive("Amount must be greater than zero"),
    paymentMode: z.enum(["CASH", "BANK_TRANSFER", "UPI", "RTGS_NEFT", "OTHER"]).default("CASH"),
    bankAccountId: z.string().optional().nullable(),
    date: z.string().or(z.date()).optional(),
    referenceNumber: z.string().max(128).optional().nullable(),
    linkedPurchaseId: z.string().optional().nullable(),
    linkedSaleId: z.string().optional().nullable(),
    writeOffAmount: z
      .union([z.string(), z.number()])
      .optional()
      .nullable()
      .refine((v) => {
        if (v == null || String(v).trim() === "") return true;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0;
      }, { message: "Write-off amount cannot be negative" }),
    cashDenominations: z
      .object({
        500: z.coerce.number().int().nonnegative().optional(),
        200: z.coerce.number().int().nonnegative().optional(),
        100: z.coerce.number().int().nonnegative().optional(),
        50: z.coerce.number().int().nonnegative().optional(),
        20: z.coerce.number().int().nonnegative().optional(),
        10: z.coerce.number().int().nonnegative().optional(),
        coins: z.coerce.number().int().nonnegative().optional(),
      })
      .optional()
      .nullable(),
    notes: z.string().max(1000).optional().nullable(),
    voucherKind: z
      .enum([
        VOUCHER_KIND.PARTY,
        VOUCHER_KIND.SHOP_EXPENSE,
        VOUCHER_KIND.CAPITAL_IN,
        VOUCHER_KIND.CAPITAL_OUT,
      ])
      .optional()
      .default(VOUCHER_KIND.PARTY),
    expenseCategory: z.enum(expenseSlugs).optional().nullable(),
    expenseSubcategory: z.string().max(128).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (["BANK_TRANSFER", "UPI", "RTGS_NEFT"].includes(data.paymentMode) && !data.bankAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select a bank account for bank / UPI / RTGS payments.",
        path: ["bankAccountId"],
      });
    }
    const kind = data.voucherKind || VOUCHER_KIND.PARTY;
    if (data.writeOffAmount != null && Number(data.writeOffAmount) > 0) {
      if (kind !== VOUCHER_KIND.PARTY || (!data.linkedSaleId && !data.linkedPurchaseId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Link a sale or purchase bill to apply a bill-wise write-off.",
          path: ["writeOffAmount"],
        });
      }
    }
    if (kind === VOUCHER_KIND.SHOP_EXPENSE) {
      if (!data.expenseCategory) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select an expense category.",
          path: ["expenseCategory"],
        });
      }
      if (data.type !== "PAYMENT_MADE") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Shop expense must be money paid out.",
          path: ["type"],
        });
      }
    } else if (!data.counterpartyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Counterparty is required",
        path: ["counterpartyId"],
      });
    }
    if (kind === VOUCHER_KIND.CAPITAL_IN && data.type !== "PAYMENT_RECEIVED") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Capital introduction must be money received.",
        path: ["type"],
      });
    }
    if (kind === VOUCHER_KIND.CAPITAL_OUT && data.type !== "PAYMENT_MADE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Drawing must be money paid out.",
        path: ["type"],
      });
    }
  });

export const CancelPaymentSchema = z.object({
  paymentId: z.string().min(1, "Payment ID is required"),
  reason: z.string().min(3, "Cancellation reason must be at least 3 characters"),
});

export const EditPaymentSchema = z.object({
  paymentId: z.string().min(1),
  expectedUpdatedAt: z.coerce.date(),
  reason: z.string().trim().min(3, "Enter a reason for the edit").max(180),
  voucher: CreatePaymentSchema,
});

export const SetLedgerOpeningSchema = z.object({
  ledger: z.enum(["cash", "bank", "party"]),
  amount: z.coerce.number(),
  bankAccountId: z.string().optional().nullable(),
  counterpartyId: z.string().optional().nullable(),
  /** For party: which side — debit (customer owes) or credit (shop owes) */
  side: z.enum(["debit", "credit"]).optional(),
  asOfDate: z.string().optional().nullable(),
});
