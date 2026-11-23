import { z } from "zod";

const empty = z.literal("");

function optionalString(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .or(empty);
}

function optionalPattern(pattern: RegExp, message: string) {
  return z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(empty)
    .refine((value) => !value || pattern.test(value), { message });
}

function optionalAmount(label: string) {
  return z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .refine((value) => {
      if (value === undefined || value === null || value === "") return true;
      const n = Number(value);
      return !Number.isNaN(n) && n >= 0;
    }, `${label} must be zero or greater`);
}

function optionalDate() {
  return z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(empty)
    .refine((value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value), {
      message: "Use a valid date",
    });
}

export const CreateCounterpartySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(191),
  phone: optionalPattern(/^\d{10}$/, "Contact 1 must be a 10-digit number"),
  email: z.string().trim().email("Invalid email").optional().or(empty).nullable(),
  address: z.string().trim().max(2000).optional().nullable().or(empty),
  type: z.enum(["SUPPLIER", "CUSTOMER", "BOTH"]),
  notes: z.string().trim().max(4000).optional().nullable().or(empty),
  partyKind: z.enum(["INDIVIDUAL", "ORGANISATION"]).optional(),
  firstName: optionalString(100),
  middleName: optionalString(100),
  lastName: optionalString(100),
  fullName: optionalString(191),
  alias: optionalString(191),
  serialNumber: optionalString(50),
  contact2: optionalPattern(/^\d{10}$/, "Contact 2 must be a 10-digit number"),
  reference: optionalString(191),
  state: optionalString(100),
  district: optionalString(100),
  taluka: optionalString(100),
  village: optionalString(100),
  pinCode: optionalPattern(/^\d{6}$/, "PIN code must be 6 digits"),
  pan: optionalPattern(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/, "PAN must look like ABCDE1234F"),
  aadhaar: optionalPattern(/^\d{12}$/, "Aadhaar must be 12 digits"),
  gstin: optionalPattern(
    /^[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z]Z[0-9A-Za-z]$/,
    "GSTIN must be 15 characters"
  ),
  occupation: optionalString(100),
  dateOfBirth: optionalDate(),
  anniversaryDate: optionalDate(),
  referenceBy: optionalString(191),
  communication: z.string().trim().max(4000).optional().nullable().or(empty),
  creditLimit: optionalAmount("Credit limit"),
  openingBalanceDate: optionalDate(),
  openingDebit: optionalAmount("Opening debit"),
  openingCredit: optionalAmount("Opening credit"),
  bankName: optionalString(191),
  ifsc: optionalPattern(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, "IFSC must look like HDFC0001234"),
  accountNumber: optionalPattern(/^\d{6,18}$/, "Account number must be 6 to 18 digits"),
  branch: optionalString(191),
  isVip: z.boolean().optional(),
  event: optionalString(191),
  udhariType: optionalString(100),
  averageRate: optionalAmount("Average rate"),
});

export const UpdateCounterpartySchema = CreateCounterpartySchema.partial();

export type CreateCounterpartyInput = z.infer<typeof CreateCounterpartySchema>;
export type UpdateCounterpartyInput = z.infer<typeof UpdateCounterpartySchema>;
