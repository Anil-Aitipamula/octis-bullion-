/**
 * Purchase validation schema — B1
 *
 * Weight and rate are validated as STRINGS and passed as strings to the
 * service layer, which constructs Decimal objects. This avoids floating-point
 * loss that would occur with z.coerce.number().
 */
import { z } from "zod";

const positiveDecimalString = (field: string) =>
  z
    .string()
    .min(1, `${field} is required`)
    .refine(
      (v) => {
        const n = parseFloat(v);
        return !isNaN(n) && n > 0;
      },
      { message: `${field} must be a positive number` },
    );

const optionalNonNegative = (label: string) =>
  z
    .string()
    .optional()
    .refine((value) => {
      if (value == null || value.trim() === "") return true;
      const n = parseFloat(value);
      return !isNaN(n) && n >= 0;
    }, { message: `${label} cannot be negative` });

export const CreatePurchaseSchema = z
  .object({
    invoiceNumber: z.string().optional().default(""),
    date: z.coerce.date(),
    supplierName: z.string().min(1, "Supplier name is required"),
    supplierContact: z.string().optional(),
    counterpartyId: z.string().optional(),
    bookedForCounterpartyId: z.string().optional().nullable(),
    bookedForName: z.string().optional().nullable(),
    metalId: z.string().min(1, "Metal is required"),
    purityId: z.string().min(1, "Purity is required"),
    itemCode: z.string().optional(),
    itemName: z.string().optional(),
    denominationId: z.string().optional(),
    weightGrams: positiveDecimalString("Weight"),
    rateType: z.enum(["FIXED", "UNFIXED"]).default("FIXED").optional(),
    ratePerGram: z.string().optional(),
    makingCharge: z.string().optional(),
    wastage: z.string().optional(),
    discountAmount: z.string().optional(),
    gstPct: z.string().optional(),
    gstAmount: z.string().optional(),
    paymentMode: z
      .enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"])
      .default("CASH"),
    notes: z.string().optional(),
    deliveryDone: z.boolean().optional().default(false),
    pendingInvoice: z.boolean().optional(),
    paymentStatus: z.enum(["PENDING", "PARTIAL", "PAID"]).optional().default("PENDING"),
    cashAmount: z.string().optional(),
    bankAmount: z.string().optional(),
    creditUsed: optionalNonNegative("Credit amount"),
    creditBook: z.enum(["CUSTOMER", "VENDOR"]).optional(),
    writeOffAmount: optionalNonNegative("Write-off amount"),
    waiveExcess: z.boolean().optional(),
    bankAccountId: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.rateType === "UNFIXED") return true;
      const n = parseFloat(data.ratePerGram || "");
      return !isNaN(n) && n > 0;
    },
    { message: "Rate per gram must be a positive number for fixed purchases", path: ["ratePerGram"] }
  );

export const FixRateSchema = z.object({
  id: z.string().min(1, "Transaction ID is required"),
  fixedRatePerGram: positiveDecimalString("Fixed rate"),
  fixingNotes: z.string().optional(),
});

export const UpdatePurchaseSchema = z.object({
  settlementRevision: z.string().optional(),
  id: z.string().min(1),
  invoiceNumber: z.string().min(1).optional(),
  date: z.coerce.date().optional(),
  supplierName: z.string().min(1).optional(),
  supplierContact: z.string().optional().nullable(),
  counterpartyId: z.string().optional().nullable(),
  bookedForCounterpartyId: z.string().optional().nullable(),
  bookedForName: z.string().optional().nullable(),
  metalId: z.string().min(1).optional(),
  purityId: z.string().min(1).optional(),
  itemCode: z.string().optional().nullable(),
  itemName: z.string().optional().nullable(),
  denominationId: z.string().optional().nullable(),
  weightGrams: z.string().optional(),
  rateType: z.enum(["FIXED", "UNFIXED"]).optional(),
  ratePerGram: z.string().optional(),
  makingCharge: z.string().optional().nullable(),
  wastage: z.string().optional().nullable(),
  discountAmount: z.string().optional().nullable(),
  gstPct: z.string().optional().nullable(),
  gstAmount: z.string().optional().nullable(),
  paymentMode: z
    .enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"])
    .optional(),
  notes: z.string().optional().nullable(),
  paymentDone: z.boolean().optional(),
  deliveryDone: z.boolean().optional(),
  pendingInvoice: z.boolean().optional(),
  paymentStatus: z.enum(["PENDING", "PARTIAL", "PAID"]).optional(),
  cashAmount: z.string().optional().nullable(),
  bankAmount: z.string().optional().nullable(),
  creditUsed: optionalNonNegative("Credit amount").nullable(),
  creditBook: z.enum(["CUSTOMER", "VENDOR"]).optional().nullable(),
  writeOffAmount: optionalNonNegative("Write-off amount").nullable(),
  waiveExcess: z.boolean().optional(),
  bankAccountId: z.string().optional().nullable(),
  fulfillmentKey: z
    .enum([
      "PAY_PEND_DEL_PEND",
      "PAY_DONE_DEL_PEND",
      "PAY_PEND_DEL_DONE",
      "PAY_DONE_DEL_DONE",
    ])
    .optional(),
});

export const CancelTransactionSchema = z.object({
  id: z.string().min(1),
  reason: z.string().min(1, "Cancellation reason is required"),
});

export type CreatePurchaseInput = z.infer<typeof CreatePurchaseSchema>;
export type FixRateInput = z.infer<typeof FixRateSchema>;
export type UpdatePurchaseInput = z.infer<typeof UpdatePurchaseSchema>;
export type CancelTransactionInput = z.infer<typeof CancelTransactionSchema>;
