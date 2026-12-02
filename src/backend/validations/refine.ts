import { z } from "zod";

const requiredDecimal = (label: string) =>
  z.string().min(1, `${label} is required`).refine((value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0;
  }, { message: `${label} cannot be negative` });

const optionalDecimal = (label: string) =>
  z.string().optional().refine((value) => {
    if (value == null || value.trim() === "") return true;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0;
  }, { message: `${label} cannot be negative` });

export const SaveRefineSchema = z.object({
  id: z.string().optional(),
  voucherNumber: z.string().min(1, "Voucher number is required"),
  date: z.coerce.date(),
  metalId: z.string().min(1, "Metal is required"),
  inputMetalId: z.string().optional(),
  outputMetalId: z.string().optional(),
  inputPurityId: z.string().optional(),
  outputPurityId: z.string().optional(),
  counterpartyId: z.string().optional(),
  partyName: z.string().min(1, "Party name is required"),
  contactNumber: z.string().optional(),
  itemCode: z.string().optional(),
  itemName: z.string().optional(),
  outWeight: requiredDecimal("Out weight"),
  outFine: requiredDecimal("Out fine"),
  touch: requiredDecimal("Touch"),
  inFine: requiredDecimal("In fine"),
  actualTouch: optionalDecimal("Actual touch"),
  actualFine: optionalDecimal("Actual fine"),
  loss: optionalDecimal("Loss"),
  inputWeight: optionalDecimal("Input weight"),
  refiningCharge: optionalDecimal("Refining charge"),
  reference: z.string().optional(),
  notes: z.string().optional(),
  sourceExchangeItemIds: z.array(z.string()).optional(),
});

export const PostRefineSchema = z.object({
  refineId: z.string().min(1),
});

export const CancelRefineSchema = z.object({
  refineId: z.string().min(1),
  reason: z.string().min(1, "Cancellation reason is required"),
});

export const CreateRefinePLTransferSchema = z.object({
  refineId: z.string().min(1),
  transferDate: z.coerce.date(),
  amount: z
    .string()
    .min(1)
    .refine((value) => Number.isFinite(Number(value)) && Number(value) > 0, {
      message: "Approved P/L amount must be greater than zero",
    }),
  destinationAccount: z.string().min(1, "Destination account is required"),
  reference: z.string().optional(),
  notes: z.string().optional(),
});

export const CancelRefinePLTransferSchema = z.object({
  transferId: z.string().min(1),
  reason: z.string().min(1, "Cancellation reason is required"),
});

export type SaveRefineInput = z.infer<typeof SaveRefineSchema>;
