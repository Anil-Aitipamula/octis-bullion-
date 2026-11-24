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
  point: optionalDecimal("Point"),
  actualTouch: optionalDecimal("Actual touch"),
  fineWeight: optionalDecimal("Fine weight"),
  applicableRate: optionalDecimal("Applicable rate"),
  metalValue: optionalDecimal("Metal value"),
});

export const SaveExchangeSchema = z.object({
  id: z.string().optional(),
  voucherNumber: z.string().min(1, "Voucher number is required"),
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
  purchaseRate: optionalDecimal("Purchase rate"),
  purchaseDiscount: optionalDecimal("Purchase discount"),
  purchaseReceipt: optionalDecimal("Purchase receipt"),
  sellRate: optionalDecimal("Sell rate"),
  sellDiscount: optionalDecimal("Sell discount"),
  sellCharges: optionalDecimal("Sell charges"),
  sellReceipt: optionalDecimal("Sell receipt"),
  items: z.array(ExchangeItemSchema).min(1, "Add at least one item"),
});

export type SaveExchangeInput = z.infer<typeof SaveExchangeSchema>;
