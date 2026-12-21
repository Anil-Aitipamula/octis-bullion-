"use client";

import { useEffect, useMemo, type CSSProperties } from "react";
import Decimal from "decimal.js";
import { Wallet } from "lucide-react";
import type { InvoiceDeliveryStatus, InvoicePaymentStatus } from "@/shared/utils/invoice-settlement";
import { INVOICE_DELIVERY_STATUS_OPTIONS } from "@/shared/utils/invoice-settlement";
import { calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import { formatCurrency } from "@/shared/utils/helpers";
import { BillStatusSelect } from "./bill-status-select";

export function DeliveryStatusSelect({ value, onChange, disabled, className, deliveredLabel }: {
  value: InvoiceDeliveryStatus;
  onChange: (value: InvoiceDeliveryStatus) => void;
  disabled?: boolean;
  className: string;
  deliveredLabel?: string;
}) {
  return (
    <select
      aria-label="Delivery status"
      value={value}
      onChange={(e) => onChange(e.target.value as InvoiceDeliveryStatus)}
      disabled={disabled}
      className={className}
    >
      {INVOICE_DELIVERY_STATUS_OPTIONS.map((option) => (
        <option key={option.key} value={option.key}>
          {option.key === "DELIVERED" ? (deliveredLabel ?? option.label) : option.label}
        </option>
      ))}
    </select>
  );
}

type BankAccountOption = {
  id: string;
  accountName: string;
  bankName: string;
  accountReference?: string;
};

type Props = {
  /** Invoice total (metal + MC). Drives live balance. */
  invoiceTotal: string | number;
  /** Already posted vouchers (edit / follow-up). */
  alreadyPaid?: string | number;
  deliveryStatus: InvoiceDeliveryStatus;
  onDeliveryStatusChange: (v: InvoiceDeliveryStatus) => void;
  deliveredLabel?: string;
  billStatus?: {
    pending: boolean;
    onChange: (pending: boolean) => void;
    completedLabel: "Received" | "Issued";
  };
  cashAmount: string;
  onCashAmountChange: (v: string) => void;
  bankAmount: string;
  onBankAmountChange: (v: string) => void;
  bankAccountId: string;
  onBankAccountIdChange: (v: string) => void;
  bankAccounts: BankAccountOption[];
  /** Inline warning under bank account (e.g. required but empty). */
  bankAccountError?: string | null;
  /** Party available store/vendor credit balance. */
  availableCredit?: string | number;
  /** Credit applied in this settlement. */
  creditUsed?: string;
  onCreditUsedChange?: (v: string) => void;
  creditLabel?: string;
  excessLabel?: string;
  /** Optional invoice write-off / round-off waiving remaining balance. */
  writeOffAmount?: string;
  onWriteOffAmountChange?: (v: string) => void;
  /** Toggle to waive overpayment excess instead of adding to store/vendor credit. */
  waiveExcess?: boolean;
  onWaiveExcessChange?: (waive: boolean) => void;
  /** Called whenever derived payment status changes from cash/bank/credit/write-off inputs. */
  onSettlementChange?: (info: {
    paymentStatus: InvoicePaymentStatus;
    paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER";
    amountPaid: string;
    balanceDue: string;
    creditUsed: string;
    writeOffAmount: string;
    waiveExcess: boolean;
    excessCredit: string;
    excessWaived: string;
  }) => void;
  disabled?: boolean;
  labelStyle?: CSSProperties;
  compact?: boolean;
  /** Hide delivery select (e.g. Exchange settlement has no delivery status). */
  showDelivery?: boolean;
};

/**
 * Gold Shop POS–style Cash + Bank + Store/Vendor Credit boxes.
 * Payment status is auto: 0 → Pending · less than total → Partial · full → Paid.
 * Overpayments beyond remaining balance flow into party store/vendor credit.
 */
export function CashBankSettlementFields({
  invoiceTotal,
  alreadyPaid = 0,
  deliveryStatus,
  onDeliveryStatusChange,
  deliveredLabel,
  billStatus,
  cashAmount,
  onCashAmountChange,
  bankAmount,
  onBankAmountChange,
  bankAccountId,
  onBankAccountIdChange,
  bankAccounts,
  bankAccountError,
  availableCredit = 0,
  creditUsed = "",
  onCreditUsedChange,
  creditLabel = "Store credit",
  excessLabel = "Excess → Store credit",
  writeOffAmount = "",
  onWriteOffAmountChange,
  waiveExcess = false,
  onWaiveExcessChange,
  onSettlementChange,
  disabled,
  labelStyle = { color: "#8b4513" },
  compact = false,
  showDelivery = true,
}: Props) {
  const settlement = useMemo(
    () =>
      calculateCashBankSettlement({
        invoiceTotal,
        cashAmount,
        bankAmount,
        creditUsed,
        writeOffAmount,
        waiveExcess,
        alreadyPaid,
      }),
    [invoiceTotal, cashAmount, bankAmount, creditUsed, writeOffAmount, waiveExcess, alreadyPaid],
  );

  const availableCreditDec = useMemo(() => {
    try {
      const d = new Decimal(availableCredit || 0).toDecimalPlaces(2);
      return d.gt(0) ? d : new Decimal(0);
    } catch {
      return new Decimal(0);
    }
  }, [availableCredit]);

  const remainingBeforeCredit = useMemo(
    () => Decimal.max(settlement.invoiceTotal.minus(settlement.alreadyPaid), 0).toDecimalPlaces(2),
    [settlement.invoiceTotal, settlement.alreadyPaid],
  );

  const maxCredit = useMemo(
    () => Decimal.min(availableCreditDec, remainingBeforeCredit).toDecimalPlaces(2),
    [availableCreditDec, remainingBeforeCredit],
  );

  useEffect(() => {
    onSettlementChange?.({
      paymentStatus: settlement.paymentStatus,
      paymentMode: settlement.paymentMode,
      amountPaid: settlement.totalPaid.toFixed(2),
      balanceDue: settlement.balanceDue.toFixed(2),
      creditUsed: settlement.creditUsed.toFixed(2),
      writeOffAmount: settlement.writeOff.toFixed(2),
      waiveExcess,
      excessCredit: settlement.excessCredit.toFixed(2),
      excessWaived: settlement.excessWaived.toFixed(2),
    });
  }, [
    settlement.paymentStatus,
    settlement.paymentMode,
    settlement.totalPaid,
    settlement.balanceDue,
    settlement.creditUsed,
    settlement.writeOff,
    waiveExcess,
    settlement.excessCredit,
    settlement.excessWaived,
    onSettlementChange,
  ]);

  const showBankPicker = settlement.bank.gt(0);
  const showCreditBox = availableCreditDec.gt(0) && Boolean(onCreditUsedChange);
  const isExcessMode = settlement.remainingBeforeWriteOff.lte(0) && settlement.rawExcess.gt(0);
  const showWriteOffBox =
    Boolean(onWriteOffAmountChange) &&
    (settlement.maxWriteOff.gt(0) || settlement.appliedWriteOff.gt(0));
  const hasExcess = settlement.excessCredit.gt(0) || settlement.excessWaived.gt(0);
  const creditBookTitle = excessLabel.toLowerCase().includes("vendor")
    ? "Vendor Credit"
    : "Store Credit";
  const displayedWriteOffInput =
    writeOffAmount || (isExcessMode && waiveExcess ? settlement.rawExcess.toFixed(2) : "");

  const fieldClass = compact ? "input-gold input-gold-sm min-w-0" : "input-gold w-full text-sm";

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-xl border border-[var(--gs-border)] bg-white/80 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">
            Direct payment · Cash / Bank
          </h4>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              settlement.excessCredit.gt(0)
                ? "bg-emerald-500/15 text-emerald-800"
                : settlement.excessWaived.gt(0) || (settlement.writeOff.gt(0) && settlement.paymentStatus === "PAID")
                  ? "bg-amber-500/15 text-amber-800"
                  : settlement.paymentStatus === "PAID"
                    ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                    : settlement.paymentStatus === "PARTIAL"
                      ? "bg-amber-500/15 text-amber-800"
                      : "bg-[var(--cream-dark)] text-[var(--text-muted)]"
            }`}
          >
            {settlement.statusLabel}
          </span>
        </div>

        {showCreditBox && (
          <div className="rounded-lg border border-[#e8c990] bg-[#fdf8f0] px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 shrink-0 text-[#9a7209]" />
                <div className="min-w-0">
                  <span className="block text-[11px] font-bold text-[var(--brown)]">
                    {creditLabel}: {formatCurrency(availableCreditDec.toFixed(2))}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Applicable: {formatCurrency(maxCredit.toFixed(2))}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-[var(--brown)]">Use ₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={disabled || maxCredit.lte(0)}
                  value={creditUsed}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "" || raw === ".") {
                      onCreditUsedChange?.(raw);
                      return;
                    }
                    try {
                      const val = new Decimal(raw);
                      if (!val.isFinite() || val.lt(0)) return;
                      onCreditUsedChange?.(val.gt(maxCredit) ? maxCredit.toFixed(2) : raw);
                    } catch {
                      /* ignore partial non-numeric input */
                    }
                  }}
                  placeholder="0"
                  className="input-gold h-7 w-24 text-right font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={disabled || maxCredit.lte(0)}
                  onClick={() => onCreditUsedChange?.(maxCredit.gt(0) ? maxCredit.toFixed(2) : "")}
                  className="rounded bg-[var(--gs-primary)] px-2 py-1 text-[10px] font-bold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  Max
                </button>
                {settlement.creditUsed.gt(0) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onCreditUsedChange?.("")}
                    className="rounded border border-[var(--gs-border)] px-1.5 py-1 text-[10px] font-semibold text-[var(--brown)] hover:bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2">
            <span className="mb-0.5 block text-xs font-semibold text-[var(--brown)]">Cash</span>
            <div className="flex items-center gap-1">
              <span className="text-xs font-semibold text-[var(--text-muted)]">₹</span>
              <input
                type="text"
                inputMode="decimal"
                disabled={disabled}
                value={cashAmount}
                aria-label="Cash amount"
                onChange={(e) => onCashAmountChange(e.target.value)}
                placeholder="0"
                className={`${fieldClass} text-right font-mono`}
              />
            </div>
          </div>
          <div className="rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2">
            <span className="mb-0.5 block text-xs font-semibold text-[var(--brown)]">Bank / UPI</span>
            <div className="flex items-center gap-1">
              <span className="text-xs font-semibold text-[var(--text-muted)]">₹</span>
              <input
                type="text"
                inputMode="decimal"
                disabled={disabled}
                value={bankAmount}
                aria-label="Bank amount"
                onChange={(e) => onBankAmountChange(e.target.value)}
                placeholder="0"
                className={`${fieldClass} text-right font-mono`}
              />
            </div>
          </div>
        </div>

        {showWriteOffBox && (
          <div className="rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-[var(--brown)]">
                  {isExcessMode
                    ? `Write-off extra paid (avoid ${creditBookTitle})`
                    : "Write-off / Close remaining balance"}
                </span>
                <span className="block text-[10px] text-[var(--text-muted)]">
                  {isExcessMode
                    ? `Leave 0 to credit ${formatCurrency(settlement.rawExcess.toFixed(2))} to ${creditBookTitle}; enter up to ${formatCurrency(settlement.rawExcess.toFixed(2))} to write it off`
                    : "Closes unpaid bill difference (not added to party balance or credit)"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold text-[var(--brown)]">₹</span>
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={disabled || settlement.maxWriteOff.lte(0)}
                  value={displayedWriteOffInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (waiveExcess) onWaiveExcessChange?.(false);
                    if (raw === "" || raw === ".") {
                      onWriteOffAmountChange?.(raw);
                      return;
                    }
                    try {
                      const val = new Decimal(raw);
                      if (!val.isFinite() || val.lt(0)) return;
                      onWriteOffAmountChange?.(
                        val.gt(settlement.maxWriteOff)
                          ? settlement.maxWriteOff.toFixed(2)
                          : raw,
                      );
                    } catch {
                      /* ignore partial non-numeric input */
                    }
                  }}
                  placeholder="0"
                  className="input-gold h-7 w-24 text-right font-mono text-xs"
                />
                {((isExcessMode && settlement.excessCredit.gt(0)) ||
                  (!isExcessMode && settlement.balanceDue.gt(0))) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (waiveExcess) onWaiveExcessChange?.(false);
                      onWriteOffAmountChange?.(settlement.maxWriteOff.toFixed(2));
                    }}
                    className="rounded border border-[#d6b372] bg-[#fdf8f0] px-2 py-1 text-[10px] font-bold text-[#8b4513] hover:bg-[#f7ebd4] disabled:opacity-40 cursor-pointer"
                  >
                    Write off {formatCurrency(settlement.maxWriteOff.toFixed(2))}
                  </button>
                )}
                {settlement.appliedWriteOff.gt(0) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onWriteOffAmountChange?.("");
                      if (waiveExcess) onWaiveExcessChange?.(false);
                    }}
                    className="rounded border border-[var(--gs-border)] px-1.5 py-1 text-[10px] font-semibold text-[var(--brown)] hover:bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {showBankPicker && (
          <div className="min-w-0">
            <label className="mb-1 block text-[10px] font-bold uppercase" style={labelStyle}>
              Bank account *
            </label>
            <select
              value={bankAccountId}
              disabled={disabled}
              onChange={(e) => onBankAccountIdChange(e.target.value)}
              className={`${fieldClass} ${
                bankAccountError ? "border-red-400 ring-1 ring-red-300" : ""
              }`}
              required
              aria-invalid={Boolean(bankAccountError)}
            >
              <option value="">Select bank account...</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountName} · {a.bankName}
                  {a.accountReference ? ` · ${a.accountReference}` : ""}
                </option>
              ))}
            </select>
            {bankAccountError && (
              <p className="mt-1 text-[11px] font-semibold text-red-600">{bankAccountError}</p>
            )}
          </div>
        )}

        <div className="space-y-1 border-t border-[var(--gs-border)] pt-2 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Invoice total</span>
            <span className="font-mono font-semibold">{formatCurrency(settlement.invoiceTotal.toFixed(2))}</span>
          </div>
          {settlement.alreadyPaid.gt(0) && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">Already paid</span>
              <span className="font-mono font-semibold text-[var(--brown)]">
                {formatCurrency(settlement.alreadyPaid.toFixed(2))}
              </span>
            </div>
          )}
          {settlement.creditUsed.gt(0) && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--brown)]">{creditLabel} applied</span>
              <span className="font-mono font-semibold text-[var(--brown)]">
                {formatCurrency(settlement.creditUsed.toFixed(2))}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Cash</span>
            <span className="font-mono">{formatCurrency(settlement.cash.toFixed(2))}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Bank / UPI</span>
            <span className="font-mono">{formatCurrency(settlement.bank.toFixed(2))}</span>
          </div>
          {settlement.writeOff.gt(0) && (
            <div className="flex justify-between gap-2">
              <span className="font-semibold text-amber-800">Write-off (waived)</span>
              <span className="font-mono font-semibold text-amber-800">
                {formatCurrency(settlement.writeOff.toFixed(2))}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-2 font-semibold">
            <span className="text-[var(--brown)]">Total settled</span>
            <span className="font-mono text-[var(--brown)]">
              {formatCurrency(settlement.totalPaid.toFixed(2))}
            </span>
          </div>
          {hasExcess && (
            <div className="space-y-1">
              {settlement.excessCredit.gt(0) && (
                <div className="flex items-center justify-between gap-2 rounded bg-emerald-50 px-1.5 py-1 font-bold text-emerald-800">
                  <span>{excessLabel}</span>
                  <span className="font-mono">
                    +{formatCurrency(settlement.excessCredit.toFixed(2))}
                  </span>
                </div>
              )}
              {settlement.excessWaived.gt(0) && (
                <div className="flex items-center justify-between gap-2 rounded bg-amber-50 px-1.5 py-1 font-bold text-amber-900">
                  <span>Excess written off (not credited)</span>
                  <span className="font-mono">
                    {formatCurrency(settlement.excessWaived.toFixed(2))}
                  </span>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-between gap-2 font-bold">
            <span className={settlement.balanceDue.gt(0) ? "text-red-700" : "text-[var(--brown)]"}>
              {settlement.balanceDue.gt(0) ? "Balance due" : "Fully paid"}
            </span>
            <span
              className={`font-mono ${
                settlement.balanceDue.gt(0) ? "text-red-700" : "text-[var(--brown)]"
              }`}
            >
              {settlement.balanceDue.gt(0)
                ? formatCurrency(settlement.balanceDue.toFixed(2))
                : formatCurrency("0.00")}
            </span>
          </div>
          {settlement.modeLabel !== "—" && (
            <p className="text-[10px] text-[var(--text-muted)]">Mode: {settlement.modeLabel}</p>
          )}
        </div>
      </div>

      {(showDelivery || billStatus) && (
        <div className={showDelivery && billStatus ? "grid grid-cols-2 gap-3" : undefined}>
          {showDelivery && (
            <label className="block min-w-0">
              <span className="mb-1 block text-xs font-bold uppercase" style={labelStyle}>
                Delivery
              </span>
              <DeliveryStatusSelect
                value={deliveryStatus}
                disabled={disabled}
                onChange={onDeliveryStatusChange}
                deliveredLabel={deliveredLabel}
                className={fieldClass}
              />
            </label>
          )}
          {billStatus && (
            <label className="block min-w-0">
              <span className="mb-1 block text-xs font-bold uppercase" style={labelStyle}>Bill</span>
              <BillStatusSelect
                {...billStatus}
                disabled={disabled}
                className={fieldClass}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
