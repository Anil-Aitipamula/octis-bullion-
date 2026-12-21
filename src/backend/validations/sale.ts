/**
 * Sale validation schema — B1
 *
 * Weight and rate are validated as STRINGS and passed as strings to the
 * service layer, which constructs Decimal objects.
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

const optionalMaking = optionalNonNegative("Making charge");

export const SaleItemSchema = z.object({
  itemCode: z.string().optional(),
  itemName: z.string().optional(),
  denominationId: z.string().optional(),
  metalId: z.string().min(1, "Metal is required"),
  purityId: z.string().min(1, "Purity is required"),
  weightGrams: positiveDecimalString("Weight"),
  ratePerGram: z.string().optional(),
  makingCharge: optionalMaking,
  wastage: optionalNonNegative("Wastage"),
  bookingRatePerGram: z.string().optional(),
  origin: z.string().max(191).optional(),
  discountAmount: optionalNonNegative("Discount"),
  otherCharges: optionalNonNegative("Other charges"),
  gstPct: optionalNonNegative("GST %"),
  gstAmount: optionalNonNegative("GST amount"),
  quantity: optionalNonNegative("Quantity"),
  unit: z.string().max(40).optional(),
  calculatedWeight: optionalNonNegative("Calculated weight"),
  tdsAmount: optionalNonNegative("TDS amount"),
});

export const CreateSaleSchema = z
  .object({
    invoiceNumber: z.string().optional().default(""),
    date: z.coerce.date(),
    buyerName: z.string().min(1, "Buyer name is required"),
    buyerContact: z.string().optional(),
    counterpartyId: z.string().optional(),
    bookedForCounterpartyId: z.string().optional().nullable(),
    bookedForName: z.string().optional().nullable(),
    metalId: z.string().optional(),
    purityId: z.string().optional(),
    weightGrams: z.string().optional(),
    rateType: z.enum(["FIXED", "UNFIXED"]).default("FIXED").optional(),
    ratePerGram: z.string().optional(),
    paymentMode: z
      .enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"])
      .default("CASH"),
    makingCharge: optionalMaking,
    notes: z.string().optional(),
    items: z.array(SaleItemSchema).min(1).optional(),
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
  .superRefine((data, ctx) => {
    const lines = data.items && data.items.length > 0 ? data.items : null;
    if (data.rateType === "UNFIXED" && lines && lines.length > 1) {
      ctx.addIssue({
        code: "custom",
        message: "An unfixed sale can contain one item.",
        path: ["items"],
      });
    }
    if (!lines) {
      if (!data.metalId) ctx.addIssue({ code: "custom", message: "Metal is required", path: ["metalId"] });
      if (!data.purityId) ctx.addIssue({ code: "custom", message: "Purity is required", path: ["purityId"] });
      const weight = parseFloat(data.weightGrams || "");
      if (!data.weightGrams || isNaN(weight) || weight <= 0) {
        ctx.addIssue({ code: "custom", message: "Weight must be a positive number", path: ["weightGrams"] });
      }
      if (data.rateType !== "UNFIXED") {
        const rate = parseFloat(data.ratePerGram || "");
        if (isNaN(rate) || rate <= 0) {
          ctx.addIssue({
            code: "custom",
            message: "Rate per gram must be a positive number for fixed sales",
            path: ["ratePerGram"],
          });
        }
      }
      return;
    }
    lines.forEach((line, index) => {
      if (data.rateType === "UNFIXED") return;
      const rate = parseFloat(line.ratePerGram || "");
      if (isNaN(rate) || rate <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "Rate per gram must be a positive number for fixed sales",
          path: ["items", index, "ratePerGram"],
        });
      }
    });
  });

export const FixSaleRateSchema = z.object({
  id: z.string().min(1, "Transaction ID is required"),
  fixedRatePerGram: positiveDecimalString("Fixed rate"),
  fixingNotes: z.string().optional(),
});

export const UpdateSaleFulfillmentSchema = z
  .object({
    id: z.string().min(1),
    paymentDone: z.boolean().optional(),
    deliveryDone: z.boolean().optional(),
    fulfillmentKey: z
      .enum([
        "PAY_PEND_DEL_PEND",
        "PAY_DONE_DEL_PEND",
        "PAY_PEND_DEL_DONE",
        "PAY_DONE_DEL_DONE",
      ])
      .optional(),
  })
  .refine((d) => d.fulfillmentKey != null || d.paymentDone != null || d.deliveryDone != null, {
    message: "Provide paymentDone/deliveryDone or fulfillmentKey",
  });

const SaleItemPriceSchema = z.object({
  id: z.string().min(1),
  ratePerGram: z.string(),
  makingCharge: z.string(),
  wastage: z.string(),
  otherCharges: z.string(),
  discountAmount: z.string(),
  gstPct: z.string(),
  gstAmount: z.string(),
});

export type SaleItemPriceInput = z.infer<typeof SaleItemPriceSchema>;

export const UpdateSaleSchema = z.object({
  itemPrices: z.array(SaleItemPriceSchema).optional(),
  settlementRevision: z.string().optional(),
  id: z.string().min(1),
  invoiceNumber: z.string().min(1).optional(),
  date: z.coerce.date().optional(),
  buyerName: z.string().min(1).optional(),
  buyerContact: z.string().optional().nullable(),
  counterpartyId: z.string().optional().nullable(),
  bookedForCounterpartyId: z.string().optional().nullable(),
  bookedForName: z.string().optional().nullable(),
  metalId: z.string().min(1).optional(),
  purityId: z.string().min(1).optional(),
  itemName: z.string().optional().nullable(),
  weightGrams: z.string().optional(),
  rateType: z.enum(["FIXED", "UNFIXED"]).optional(),
  ratePerGram: z.string().optional(),
  makingCharge: z.string().optional().nullable(),
  wastage: z.string().optional().nullable(),
  otherCharges: optionalNonNegative("Other charges").nullable(),
  discountAmount: optionalNonNegative("Discount").nullable(),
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

export type CreateSaleInput = z.infer<typeof CreateSaleSchema>;
export type FixSaleRateInput = z.infer<typeof FixSaleRateSchema>;
export type UpdateSaleFulfillmentInput = z.infer<typeof UpdateSaleFulfillmentSchema>;
export type UpdateSaleInput = z.infer<typeof UpdateSaleSchema>;
