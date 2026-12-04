/**
 * Default shop identity for tax invoices and payment vouchers.
 * Used when no per-print profile override is passed.
 */
export type ShopPrintProfile = {
  store_name: string;
  tagline?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  bank_details?: string;
  terms_footer_note?: string;
  footer_text?: string;
};

export const DEFAULT_SHOP_PRINT_PROFILE: ShopPrintProfile = {
  store_name: "Vibhava Gold",
  address:
    "Shop no:3, Raja gopalachari street,\nopp Krishna Residency hotel, AMC complex,\nGovernorpet, Vijayawada",
  footer_text: "Vibhava Gold",
  terms_footer_note: "E&O.E :: For Terms & Conditions SEE Overleaf.",
};
