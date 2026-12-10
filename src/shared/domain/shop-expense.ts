/** Gold Shop–style shop expense categories (guided presets). */
export const SHOP_EXPENSE_PRESETS = [
  {
    slug: "utilities",
    label: "Electricity / Utilities",
    subs: ["Electricity", "Water", "Internet", "Telephone"],
    defaultSub: "Electricity",
  },
  {
    slug: "staff",
    label: "Staff Expense / Salary",
    subs: ["Salary", "Bonus", "Advance"],
    defaultSub: "Salary",
  },
  {
    slug: "rent",
    label: "Shop Rent",
    hideSub: true,
    defaultSub: "",
  },
  {
    slug: "staff_welfare",
    label: "Staff Welfare / Tea / Food",
    subs: ["Tea/Coffee", "Lunch", "Snacks", "Festival", "Meals"],
    defaultSub: "Tea/Coffee",
  },
  {
    slug: "stationery",
    label: "Stationery / Printing",
    subs: ["Paper", "Ink/Toner", "Packaging", "Bills"],
    defaultSub: "Paper",
  },
  {
    slug: "maintenance",
    label: "Maintenance / Repair",
    subs: ["CCTV", "AC Service", "Cleaning", "Furniture"],
    defaultSub: "CCTV",
  },
  {
    slug: "marketing",
    label: "Marketing / Promotion",
    hideSub: true,
    defaultSub: "",
  },
  {
    slug: "other",
    label: "Other Miscellaneous",
    hideSub: true,
    defaultSub: "",
  },
] as const;

export type ShopExpenseSlug = (typeof SHOP_EXPENSE_PRESETS)[number]["slug"];

export function findShopExpensePreset(slug: string | null | undefined) {
  if (!slug) return null;
  return SHOP_EXPENSE_PRESETS.find((p) => p.slug === slug) || null;
}

export function shopExpensePartyLabel(category: string, subcategory?: string | null) {
  const preset = findShopExpensePreset(category);
  const cat = preset?.label || category || "Shop Expense";
  const sub = (subcategory || "").trim();
  return sub ? `Expense · ${cat} · ${sub}` : `Expense · ${cat}`;
}

/** Payment.voucherKind values */
export const VOUCHER_KIND = {
  PARTY: "PARTY",
  SHOP_EXPENSE: "SHOP_EXPENSE",
  CAPITAL_IN: "CAPITAL_IN",
  CAPITAL_OUT: "CAPITAL_OUT",
} as const;

export type VoucherKind = (typeof VOUCHER_KIND)[keyof typeof VOUCHER_KIND];
