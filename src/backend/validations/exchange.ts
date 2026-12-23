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
  itemCount: z
    .string()
    .optional()
    .refine((value) => {
      if (value == null || value.trim() === "") return true;
      const n = Number(value);
      return Number.isInteger(n) && n > 0;
    }, { message: "Item count must be a positive whole number" }),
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
  gstPct: optionalDecimal("GST %"),
  gstAmount: optionalDecimal("GST amount"),
  pendingInvoice: z.boolean().optional(),
  deliveryDone: z.boolean().optional(),
  settlementRevision: z.string().optional(),
  paymentMode: z
    .enum(["CASH", "BANK_TRANSFER", "OTHER", "UPI", "RTGS_NEFT"])
    .optional()
    .default("CASH"),
  bankAccountId: z.string().optional().nullable(),
  cashAmount: optionalDecimal("Cash amount"),
  bankAmount: optionalDecimal("Bank amount"),
  creditUsed: optionalDecimal("Credit amount"),
  creditBook: z.enum(["CUSTOMER", "VENDOR"]).optional(),
  writeOffAmount: optionalDecimal("Write-off amount"),
  waiveExcess: z.boolean().optional(),
  items: z.array(ExchangeItemSchema).min(1, "Add at least one item"),
}).superRefine((data, ctx) => {
  const paid = Number(data.purchaseReceipt || 0);
  const received = Number(data.sellReceipt || 0);
  const cash = Number(data.cashAmount || 0);
  const bank = Number(data.bankAmount || 0);
  const hasDue =
    (Number.isFinite(paid) && paid > 0) || (Number.isFinite(received) && received > 0);
  const hasInstallment =
    (Number.isFinite(cash) && cash > 0) || (Number.isFinite(bank) && bank > 0);
  if ((hasDue || hasInstallment) && !data.counterpartyId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Select a customer/vendor when Exchange has cash or bank settlement.",
      path: ["counterpartyId"],
    });
  }
  if (hasInstallment && Number.isFinite(bank) && bank > 0 && !data.bankAccountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Select a bank account for the bank settlement leg.",
      path: ["bankAccountId"],
    });
  }
});

export const ExchangeCashBankSchema = z.object({
  exchangeId: z.string().min(1),
  cashAmount: optionalDecimal("Cash amount"),
  bankAmount: optionalDecimal("Bank amount"),
  creditUsed: optionalDecimal("Credit amount"),
  creditBook: z.enum(["CUSTOMER", "VENDOR"]).optional(),
  writeOffAmount: optionalDecimal("Write-off amount"),
  waiveExcess: z.boolean().optional(),
  bankAccountId: z.string().optional().nullable(),
}).superRefine((data, ctx) => {
  const cash = Number(data.cashAmount || 0);
  const bank = Number(data.bankAmount || 0);
  const credit = Number(data.creditUsed || 0);
  const writeOff = Number(data.writeOffAmount || 0);
  if (
    (!Number.isFinite(cash) || cash <= 0) &&
    (!Number.isFinite(bank) || bank <= 0) &&
    (!Number.isFinite(credit) || credit <= 0) &&
    (!Number.isFinite(writeOff) || writeOff <= 0)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Enter a cash, bank, credit, or write-off amount.",
      path: ["cashAmount"],
    });
  }
  if (Number.isFinite(bank) && bank > 0 && !data.bankAccountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Select a bank account for the bank settlement leg.",
      path: ["bankAccountId"],
    });
  }
});

export type SaveExchangeInput = z.infer<typeof SaveExchangeSchema>;

export const ExchangeBillStatusSchema = z.object({
  id: z.string().min(1),
  pendingInvoice: z.boolean(),
});

export const ExchangeDeliveryStatusSchema = z.object({
  id: z.string().min(1),
  deliveryDone: z.boolean(),
});
