import { z } from "zod";

const optionalDecimal = (label: string) =>
  z
    .string()
    .optional()
    .refine((value) => {
      if (value == null || value.trim() === "") return true;
      const n = Number(value);
      return Number.isFinite(n) && n >= 0;
    }, { message: `${label} cannot be negative` });

/** Point may be negative (commercial purity deduction). */
const optionalSignedDecimal = (label: string) =>
  z
    .string()
    .optional()
    .refine((value) => {
      if (value == null || value.trim() === "") return true;
      const n = Number(value);
      return Number.isFinite(n);
    }, { message: `${label} must be a number` });

export const ExchangeItemSchema = z.object({
  itemCode: z.string().optional(),
  itemName: z.string().optional(),
  metalId: z.string().optional(),
  purityId: z.string().optional(),
  grossWeight: z.string().min(1, "Gross weight is required").refine((value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0;
  }, { message: "Gross weight must be positive" }),
  touch: optionalDecimal("Touch"),
  point: optionalSignedDecimal("Point"),
  actualTouch: optionalDecimal("Actual touch"),
  fineWeight: optionalDecimal("Fine weight"),
  applicableRate: optionalDecimal("Applicable rate"),
  metalValue: optionalDecimal("Metal value"),
  makingCharges: optionalDecimal("Making charges"),
  wastage: optionalDecimal("Wastage"),
  additionalCharges: optionalDecimal("Additional charges"),
});

export const SaveExchangeSchema = z.object({
  id: z.string().optional(),
  voucherNumber: z.string().optional().default(""),
  date: z.coerce.date(),
  metalId: z.string().min(1, "Metal is required"),
  purityId: z.string().optional(),
  counterpartyId: z.string().optional(),
  partyName: z.string().min(1, "Party name is required"),
  contactNumber: z.string().optional(),
  ledgerAction: z.string().optional(),
  mode: z.enum(["EXCHANGE", "PURCHASE", "SELL"]),
  makingType: z.string().optional(),
  makingAmount: optionalDecimal("Making amount"),
  targetFineWeight: optionalDecimal("Ex. fine weight"),
  purchaseRate: optionalDecimal("Purchase rate"),
  purchaseDiscount: optionalDecimal("Purchase discount"),
  purchaseReceipt: optionalDecimal("Purchase receipt"),
  sellRate: optionalDecimal("Sell rate"),
  sellDiscount: optionalDecimal("Sell discount"),
  sellCharges: optionalDecimal("Sell charges"),
  sellReceipt: optionalDecimal("Sell receipt"),
  paymentMode: z.enum(["CASH", "BANK_TRANSFER", "UPI", "RTGS_NEFT"]).optional().default("CASH"),
  bankAccountId: z.string().optional().nullable(),
  items: z.array(ExchangeItemSchema).min(1, "Add at least one item"),
}).superRefine((data, ctx) => {
  const paid = Number(data.purchaseReceipt || 0);
  const received = Number(data.sellReceipt || 0);
  const hasMoney =
    (Number.isFinite(paid) && paid > 0) || (Number.isFinite(received) && received > 0);
  if (hasMoney && !data.counterpartyId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Select a customer/vendor when Exchange has cash or bank settlement.",
      path: ["counterpartyId"],
    });
  }
  const mode = data.paymentMode || "CASH";
  if (hasMoney && ["BANK_TRANSFER", "UPI", "RTGS_NEFT"].includes(mode) && !data.bankAccountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Select a bank account for bank settlement.",
      path: ["bankAccountId"],
    });
  }
});

export type SaveExchangeInput = z.infer<typeof SaveExchangeSchema>;
