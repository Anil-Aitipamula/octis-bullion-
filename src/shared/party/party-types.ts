/** Legacy Bullion party kind (Individual / Organisation). */

export const PARTY_KIND_OPTIONS = [
  { value: "INDIVIDUAL", label: "Individual" },
  { value: "ORGANISATION", label: "Organisation" },
] as const;

export type PartyKindValue = (typeof PARTY_KIND_OPTIONS)[number]["value"];

/** Trade role on counterparty — customer vs business party stay separate. */
export const TRADE_ROLE = {
  CUSTOMER: "CUSTOMER",
  SUPPLIER: "SUPPLIER",
  BOTH: "BOTH",
} as const;

export type TradeRoleValue = (typeof TRADE_ROLE)[keyof typeof TRADE_ROLE];

export const VENDOR_TAG_OPTIONS = [
  "priority",
  "trusted",
  "risky",
  "new",
  "premium",
  "local",
  "outstation",
] as const;

export type VendorTagValue = (typeof VENDOR_TAG_OPTIONS)[number];

/** Party module role — vendors trade metal; owner/partner used for capital & drawings. */
export const VENDOR_ROLE_OPTIONS = [
  { value: "VENDOR", label: "Vendor / Supplier" },
  { value: "OWNER", label: "Owner" },
  { value: "PARTNER", label: "Partner" },
] as const;

export type VendorRoleValue = (typeof VENDOR_ROLE_OPTIONS)[number]["value"];

export function isOwnerOrPartner(vendorType?: string | null): boolean {
  return vendorType === "OWNER" || vendorType === "PARTNER";
}

/** Purchase picker: SUPPLIER/BOTH who are not owner/partner capital parties. */
export function isPurchaseVendor(
  type: string | null | undefined,
  vendorType?: string | null,
): boolean {
  if (isOwnerOrPartner(vendorType)) return false;
  return type === "SUPPLIER" || type === "BOTH";
}

export function isCustomerTradeRole(
  type: string | null | undefined,
  types?: string[] | null
): boolean {
  if (type === "CUSTOMER") return true;
  const list = types || [];
  return list.includes("CUSTOMER") && !list.includes("SUPPLIER") && !list.includes("BOTH");
}

export function isBusinessPartyTradeRole(
  type: string | null | undefined,
  types?: string[] | null
): boolean {
  if (type === "SUPPLIER" || type === "BOTH") return true;
  const list = types || [];
  return list.includes("SUPPLIER") || list.includes("BOTH");
}

export function generateVendorCodeFromName(name: string): string {
  if (!name?.trim()) return "";
  return name.trim().substring(0, 3).toUpperCase().replace(/\s/g, "");
}

export function legacyTypesFromTradeType(
  type: TradeRoleValue | null | undefined
): TradeRoleValue[] {
  if (type === "SUPPLIER" || type === "CUSTOMER" || type === "BOTH") {
    return [type];
  }
  return [];
}

export function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}
