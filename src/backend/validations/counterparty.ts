import { z } from "zod";

const empty = z.literal("");
const partyKindEnum = z.enum(["INDIVIDUAL", "ORGANISATION"]);

function optionalString(max: number) {
  return z.string().trim().max(max).optional().nullable().or(empty);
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

/** Business party (Add Party) — trade role SUPPLIER; kind Individual/Organisation */
export const CreatePartySchema = z.object({
  party_name: z.string().trim().min(1, "Party name is required").max(191),
  partyKind: partyKindEnum.optional().default("INDIVIDUAL"),
  mobile: optionalPattern(/^\d{10,15}$/, "Mobile must be 10–15 digits"),
  email: z.string().trim().email("Invalid email").optional().or(empty).nullable(),
  pan_number: optionalPattern(
    /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/,
    "PAN must look like ABCDE1234F"
  ),
  gst_number: optionalString(20),
  address: z.string().trim().max(2000).optional().nullable().or(empty),
  city: optionalString(100),
  bank_name: optionalString(191),
  bank_account: optionalPattern(/^\d{6,18}$/, "Account number must be 6 to 18 digits"),
  bank_ifsc: optionalPattern(
    /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/,
    "IFSC must look like HDFC0001234"
  ),
  bank_branch: optionalString(191),
  notes: z.string().trim().max(4000).optional().nullable().or(empty),
  vendor_code: optionalString(20),
  vendor_type: z.enum(["VENDOR", "OWNER", "PARTNER"]).optional().default("VENDOR"),
  whatsapp: optionalPattern(/^\d{10,15}$/, "WhatsApp must be 10–15 digits"),
  tags: z.array(z.string().trim().max(40)).optional().default([]),
  types: z.tuple([z.literal("SUPPLIER")]).default(["SUPPLIER"]),
  openingDebit: optionalString(20),
  openingCredit: optionalString(20),
  openingBalanceDate: optionalDate(),
});

export const UpdatePartySchema = CreatePartySchema.partial().extend({
  partyKind: partyKindEnum.optional(),
  types: z.tuple([z.literal("SUPPLIER")]).optional(),
  vendor_type: z.enum(["VENDOR", "OWNER", "PARTNER"]).optional(),
});

/** Retail customer (Add Customer) — separate from business party */
export const CreateCustomerSchema = z.object({
  party_name: z.string().trim().min(1, "Name is required").max(191),
  partyKind: partyKindEnum.optional().default("INDIVIDUAL"),
  mobile: optionalPattern(/^\d{10,15}$/, "Mobile must be 10–15 digits"),
  email: z.string().trim().email("Invalid email").optional().or(empty).nullable(),
  city: optionalString(100),
  address: z.string().trim().max(2000).optional().nullable().or(empty),
  aadhaar: optionalPattern(/^\d{12}$/, "Aadhaar must be 12 digits"),
  pan_number: optionalPattern(
    /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/,
    "PAN must look like ABCDE1234F"
  ),
  dateOfBirth: optionalDate(),
  anniversaryDate: optionalDate(),
  notes: z.string().trim().max(4000).optional().nullable().or(empty),
  types: z.tuple([z.literal("CUSTOMER")]).default(["CUSTOMER"]),
  openingDebit: optionalString(20),
  openingCredit: optionalString(20),
  openingBalanceDate: optionalDate(),
});

export const UpdateCustomerSchema = CreateCustomerSchema.partial().extend({
  types: z.tuple([z.literal("CUSTOMER")]).optional(),
  partyKind: partyKindEnum.optional(),
});

export type CreatePartyInput = z.infer<typeof CreatePartySchema>;
export type UpdatePartyInput = z.infer<typeof UpdatePartySchema>;
export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;

/** @deprecated */
export const CreateCounterpartySchema = z.object({
  name: z.string().trim().min(1).max(191),
  phone: optionalPattern(/^\d{10}$/, "Contact must be 10 digits"),
  email: z.string().trim().email().optional().or(empty).nullable(),
  address: z.string().trim().max(2000).optional().nullable().or(empty),
  type: z.enum(["CUSTOMER", "SUPPLIER", "BOTH"]),
  partyKind: partyKindEnum.optional(),
  notes: z.string().trim().max(4000).optional().nullable().or(empty),
});

export const UpdateCounterpartySchema = CreateCounterpartySchema.partial();
export type CreateCounterpartyInput = z.infer<typeof CreateCounterpartySchema>;
export type UpdateCounterpartyInput = z.infer<typeof UpdateCounterpartySchema>;
