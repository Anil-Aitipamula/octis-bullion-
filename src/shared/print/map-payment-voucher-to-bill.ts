/**
 * Gold Shop mapVoucherToBill — maps PAY/REC slips into payment_voucher bill shape.
 */

export type GoldShopVoucherLineInput = {
  mode: "cash" | "bank" | "metal";
  number: string;
  amount: number | string;
  weight?: number | string;
};

export type PaymentVoucherBill = {
  bill_type: "payment_voucher";
  voucher_title: string;
  bill_number: string;
  parent_voucher: string | null;
  bill_date: string | Date | null;
  created_at: string;
  metal_label: string;
  notes: string;
  customers: { name: string; mobile?: string | null; address?: string | null };
  voucher_lines: Array<{
    mode: string;
    mode_label: string;
    number: string;
    amount: number;
    weight: number;
  }>;
  cash_amount: number;
  bank_amount: number;
  gold_amount: number;
  total_amount: number;
  metal_total_grams: number;
  items: [];
  subtotal: number;
  tax_percent: number;
  tax_amount: number;
  amount_paid: number;
  balance_due: number;
};

const MODE_LABELS: Record<string, string> = {
  cash: "Cash",
  bank: "Bank",
  metal: "Metal",
};

function parseNum(v: string | number | null | undefined): number {
  const n = parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n : 0;
}

export function mapVoucherToBill(opts: {
  vouchers?: GoldShopVoucherLineInput[];
  partyName?: string;
  partyPhone?: string | null;
  partyAddress?: string | null;
  parentVoucher?: string | null;
  date?: string | Date | null;
  title?: string;
  metalLabel?: string;
  description?: string;
  /** Linked invoice grand total (₹) — shown on receipt summary */
  invoiceTotal?: string | number | null;
  /** Cumulative paid on invoice after this receipt */
  invoiceAmountPaid?: string | number | null;
  /** Remaining balance on invoice after this receipt */
  invoiceBalanceDue?: string | number | null;
}): PaymentVoucherBill {
  const voucherLines = (opts.vouchers || []).map((v) => ({
    mode: v.mode,
    mode_label: MODE_LABELS[v.mode] || v.mode,
    number: v.number,
    amount: parseNum(v.amount),
    weight: parseNum(v.weight),
  }));

  const totalCash = voucherLines
    .filter((v) => v.mode === "cash")
    .reduce((s, v) => s + v.amount, 0);
  const totalBank = voucherLines
    .filter((v) => v.mode === "bank")
    .reduce((s, v) => s + v.amount, 0);
  const totalMetal = voucherLines
    .filter((v) => v.mode === "metal")
    .reduce((s, v) => s + v.weight, 0);
  const totalMoney = totalCash + totalBank;

  const billNumber =
    voucherLines.length === 1
      ? voucherLines[0]!.number
      : opts.parentVoucher || voucherLines[0]?.number || "—";

  const date = opts.date || null;
  const invoiceTotal = parseNum(opts.invoiceTotal);
  const invoicePaid =
    opts.invoiceAmountPaid != null && String(opts.invoiceAmountPaid).trim() !== ""
      ? parseNum(opts.invoiceAmountPaid)
      : totalMoney;
  const balanceDue =
    opts.invoiceBalanceDue != null && String(opts.invoiceBalanceDue).trim() !== ""
      ? parseNum(opts.invoiceBalanceDue)
      : Math.max(invoiceTotal - invoicePaid, 0);

  return {
    bill_type: "payment_voucher",
    voucher_title: opts.title || "Payment Voucher",
    bill_number: billNumber,
    parent_voucher: opts.parentVoucher || null,
    bill_date: date,
    created_at: date
      ? typeof date === "string"
        ? `${String(date).slice(0, 10)}T12:00:00+05:30`
        : new Date(date).toISOString()
      : new Date().toISOString(),
    metal_label: opts.metalLabel || "Gold",
    notes: opts.description || "",
    customers: {
      name: opts.partyName || "—",
      mobile: opts.partyPhone || null,
      address: opts.partyAddress || null,
    },
    voucher_lines: voucherLines,
    cash_amount: totalCash,
    bank_amount: totalBank,
    gold_amount: totalMetal,
    total_amount: totalMoney,
    metal_total_grams: totalMetal,
    items: [],
    subtotal: invoiceTotal > 0 ? invoiceTotal : totalMoney,
    tax_percent: 0,
    tax_amount: 0,
    amount_paid: invoicePaid,
    balance_due: balanceDue,
  };
}

/** Map Octis Payment slips → Gold Shop voucher lines.
 * Cash/bank legs stay money-only; invoice metal weight is applied via metalContextFromSlips
 * onto the bill summary (gold_amount), not duplicated on every money line.
 */
export function octisSlipsToVoucherLines(
  slips: Array<{
    paymentNumber: string;
    paymentMode: string;
    amount: string | number;
    type?: string;
    metalWeightGrams?: string | number | null;
  }>,
): GoldShopVoucherLineInput[] {
  return slips.map((s) => {
    const mode = String(s.paymentMode || "").toUpperCase();
    if (mode === "METAL") {
      return {
        mode: "metal",
        number: s.paymentNumber,
        amount: 0,
        weight: s.metalWeightGrams ?? 0,
      };
    }
    const isBank =
      mode.includes("BANK") || mode === "UPI" || mode === "RTGS_NEFT" || mode === "CARD";
    return {
      mode: isBank ? "bank" : "cash",
      number: s.paymentNumber,
      amount: s.amount,
      weight: 0,
    };
  });
}

/** Pull metal label / weight from the first slip that carries invoice metal context. */
export function metalContextFromSlips(
  slips: Array<{ metalWeightGrams?: string | number | null; metalLabel?: string | null }>,
): { metalLabel: string; metalWeightGrams: number } {
  const withMeta = slips.find(
    (s) => s.metalWeightGrams != null && String(s.metalWeightGrams).trim() !== "",
  );
  return {
    metalLabel: withMeta?.metalLabel?.trim() || "Gold",
    metalWeightGrams: parseNum(withMeta?.metalWeightGrams),
  };
}

/** Pull invoice total / paid / balance from the first slip that carries them. */
export function invoiceSettlementFromSlips(
  slips: Array<{
    invoiceTotalAmount?: string | number | null;
    invoiceAmountPaid?: string | number | null;
    invoiceBalanceDue?: string | number | null;
  }>,
): {
  invoiceTotal?: string;
  invoiceAmountPaid?: string;
  invoiceBalanceDue?: string;
} {
  const withMeta = slips.find(
    (s) =>
      (s.invoiceTotalAmount != null && String(s.invoiceTotalAmount).trim() !== "") ||
      (s.invoiceBalanceDue != null && String(s.invoiceBalanceDue).trim() !== ""),
  );
  if (!withMeta) return {};
  return {
    invoiceTotal:
      withMeta.invoiceTotalAmount != null ? String(withMeta.invoiceTotalAmount) : undefined,
    invoiceAmountPaid:
      withMeta.invoiceAmountPaid != null ? String(withMeta.invoiceAmountPaid) : undefined,
    invoiceBalanceDue:
      withMeta.invoiceBalanceDue != null ? String(withMeta.invoiceBalanceDue) : undefined,
  };
}
