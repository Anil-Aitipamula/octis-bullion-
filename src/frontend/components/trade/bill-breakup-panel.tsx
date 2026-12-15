"use client";

import Decimal from "decimal.js";

function money(value: string | number | Decimal | null | undefined): Decimal {
  if (value == null || value === "") return new Decimal(0);
  try {
    const n = value instanceof Decimal ? value : new Decimal(value);
    return n.isFinite() ? n : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function formatInr(value: string | number | Decimal) {
  return money(value).toNumber().toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export type BillBreakupValues = {
  metalAmount?: string | number | Decimal | null;
  makingCharge?: string | number | Decimal | null;
  wastage?: string | number | Decimal | null;
  otherCharges?: string | number | Decimal | null;
  /** Optional label for "other" row (e.g. Wastage / Additional) */
  otherLabel?: string;
  discountAmount?: string | number | Decimal | null;
  subtotal?: string | number | Decimal | null;
  gstPct?: string | number | Decimal | null;
  gstAmount?: string | number | Decimal | null;
  grandTotal: string | number | Decimal;
  title?: string;
};

/**
 * Cream/gold invoice total panel: Metal → Making → Other → Discount → Taxable → GST → Grand.
 */
export function BillBreakupPanel({
  metalAmount,
  makingCharge,
  wastage,
  otherCharges,
  otherLabel = "Other charges",
  discountAmount,
  subtotal,
  gstPct,
  gstAmount,
  grandTotal,
  title = "Bill total",
  className = "",
}: BillBreakupValues & { className?: string }) {
  const metal = money(metalAmount);
  const making = money(makingCharge);
  const waste = money(wastage);
  const other = money(otherCharges);
  const discount = money(discountAmount);
  const gst = money(gstAmount);
  const pct = money(gstPct);
  const taxable =
    subtotal != null && subtotal !== ""
      ? money(subtotal)
      : Decimal.max(metal.plus(making).plus(waste).plus(other).minus(discount), 0).toDecimalPlaces(2);
  const grand = money(grandTotal);

  const rows: Array<{ label: string; value: string; tone?: "muted" | "minus" | "gst" | "grand" }> = [
    { label: "Metal", value: `₹${formatInr(metal)}` },
  ];
  if (making.gt(0)) rows.push({ label: "Making", value: `+ ₹${formatInr(making)}` });
  if (waste.gt(0)) rows.push({ label: "Wastage", value: `+ ₹${formatInr(waste)}` });
  if (other.gt(0)) rows.push({ label: otherLabel, value: `+ ₹${formatInr(other)}` });
  if (discount.gt(0)) rows.push({ label: "Discount", value: `− ₹${formatInr(discount)}`, tone: "minus" });
  rows.push({ label: "Taxable", value: `₹${formatInr(taxable)}`, tone: "muted" });
  if (gst.gt(0) || pct.gt(0)) {
    rows.push({
      label: pct.gt(0) ? `GST (${pct.toFixed(2)}%)` : "GST",
      value: `+ ₹${formatInr(gst)}`,
      tone: "gst",
    });
  }

  return (
    <div
      className={`rounded-xl border border-[var(--gs-border)] bg-[var(--cream)]/80 px-3.5 py-3 ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown)]">
          {title}
        </span>
        <span className="font-mono text-base font-bold text-[var(--brown)]">
          ₹{formatInr(grand)}
        </span>
      </div>
      <div className="space-y-1">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 text-[11px]"
          >
            <span
              className={
                row.tone === "grand"
                  ? "font-semibold text-[var(--brown)]"
                  : row.tone === "minus"
                    ? "text-rose-700"
                    : row.tone === "gst"
                      ? "text-[var(--gold-dark)]"
                      : "text-[var(--brown-light)]"
              }
            >
              {row.label}
            </span>
            <span
              className={`font-mono font-semibold ${
                row.tone === "minus"
                  ? "text-rose-700"
                  : row.tone === "gst"
                    ? "text-[var(--gold-dark)]"
                    : "text-[var(--text-primary)]"
              }`}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Compact GST % + ₹ inputs with auto-calc from taxable when amount is not manual. */
export function GstFields({
  gstPct,
  gstAmount,
  onPctChange,
  onAmountChange,
  taxable,
  disabled,
  compact = false,
}: {
  gstPct: string;
  gstAmount: string;
  onPctChange: (pct: string, computedAmount: string) => void;
  onAmountChange: (amount: string) => void;
  taxable: string | number | Decimal;
  disabled?: boolean;
  compact?: boolean;
}) {
  const taxableDec = money(taxable);
  const labelClass = compact
    ? "mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[var(--brown)]"
    : "mb-1 block text-[10px] font-semibold text-[var(--brown)]";
  const fieldClass = compact
    ? "input-gold input-gold-sm font-mono text-right"
    : "w-full rounded-lg border border-[var(--gs-border)] bg-white px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[#C59A58] focus:outline-none";

  return (
    <div className={compact ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-2 gap-2"}>
      <label className="block min-w-0">
        <span className={labelClass}>GST %</span>
        <input
          type="number"
          min="0"
          max="100"
          step="0.01"
          disabled={disabled}
          value={gstPct}
          onChange={(e) => {
            const pct = e.target.value;
            const pctDec = money(pct);
            const computed =
              pctDec.gt(0) && taxableDec.gt(0)
                ? taxableDec.times(pctDec).dividedBy(100).toFixed(2)
                : "";
            onPctChange(pct, computed);
          }}
          className={fieldClass}
          placeholder="0"
        />
      </label>
      <label className="block min-w-0">
        <span className={labelClass}>GST ₹</span>
        <input
          type="number"
          min="0"
          step="0.01"
          disabled={disabled}
          value={gstAmount}
          onChange={(e) => onAmountChange(e.target.value)}
          className={fieldClass}
          placeholder="0.00"
        />
      </label>
    </div>
  );
}
