"use client";

import { useEffect, useMemo, type CSSProperties } from "react";
import type { InvoiceDeliveryStatus, InvoicePaymentStatus } from "@/shared/utils/invoice-settlement";
import { INVOICE_DELIVERY_STATUS_OPTIONS } from "@/shared/utils/invoice-settlement";
import { calculateCashBankSettlement } from "@/shared/utils/cash-bank-settlement";
import { formatCurrency } from "@/shared/utils/helpers";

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
  cashAmount: string;
  onCashAmountChange: (v: string) => void;
  bankAmount: string;
  onBankAmountChange: (v: string) => void;
  bankAccountId: string;
  onBankAccountIdChange: (v: string) => void;
  bankAccounts: BankAccountOption[];
  /** Inline warning under bank account (e.g. required but empty). */
  bankAccountError?: string | null;
  /** Called whenever derived payment status changes from cash/bank inputs. */
  onSettlementChange?: (info: {
    paymentStatus: InvoicePaymentStatus;
    paymentMode: "CASH" | "BANK_TRANSFER" | "OTHER";
    amountPaid: string;
    balanceDue: string;
  }) => void;
  disabled?: boolean;
  labelStyle?: CSSProperties;
  /** Hide delivery select (e.g. Exchange settlement has no delivery status). */
  showDelivery?: boolean;
};

/**
 * Gold Shop POS–style Cash + Bank boxes.
 * Payment status is auto: 0 → Pending · less than total → Partial · full → Paid.
 * Each non-zero leg posts its own voucher on save.
 */
export function CashBankSettlementFields({
  invoiceTotal,
  alreadyPaid = 0,
  deliveryStatus,
  onDeliveryStatusChange,
  cashAmount,
  onCashAmountChange,
  bankAmount,
  onBankAmountChange,
  bankAccountId,
  onBankAccountIdChange,
  bankAccounts,
  bankAccountError,
  onSettlementChange,
  disabled,
  labelStyle = { color: "#8b4513" },
  showDelivery = true,
}: Props) {
  const settlement = useMemo(
    () =>
      calculateCashBankSettlement({
        invoiceTotal,
        cashAmount,
        bankAmount,
        alreadyPaid,
      }),
    [invoiceTotal, cashAmount, bankAmount, alreadyPaid],
  );

  useEffect(() => {
    onSettlementChange?.({
      paymentStatus: settlement.paymentStatus,
      paymentMode: settlement.paymentMode,
      amountPaid: settlement.totalPaid.toFixed(2),
      balanceDue: settlement.balanceDue.toFixed(2),
    });
  }, [
    settlement.paymentStatus,
    settlement.paymentMode,
    settlement.totalPaid,
    settlement.balanceDue,
    onSettlementChange,
  ]);

  const showBankPicker = settlement.bank.gt(0);

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-xl border border-[var(--gs-border)] bg-white/80 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">
            Direct payment · Cash / Bank
          </h4>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              settlement.paymentStatus === "PAID"
                ? "bg-[var(--gs-primary)]/10 text-[var(--brown)]"
                : settlement.paymentStatus === "PARTIAL"
                  ? "bg-amber-500/15 text-amber-800"
                  : "bg-[var(--cream-dark)] text-[var(--text-muted)]"
            }`}
          >
            {settlement.statusLabel}
          </span>
        </div>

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
                onChange={(e) => onCashAmountChange(e.target.value)}
                placeholder="0"
                className="input-gold w-full text-right font-mono text-sm"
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
                onChange={(e) => onBankAmountChange(e.target.value)}
                placeholder="0"
                className="input-gold w-full text-right font-mono text-sm"
              />
            </div>
          </div>
        </div>

        {showBankPicker && (
          <div className="min-w-0">
            <label className="mb-1 block text-[10px] font-bold uppercase" style={labelStyle}>
              Bank account *
            </label>
            <select
              value={bankAccountId}
              disabled={disabled}
              onChange={(e) => onBankAccountIdChange(e.target.value)}
              className={`input-gold w-full text-sm ${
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
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Cash</span>
            <span className="font-mono">{formatCurrency(settlement.cash.toFixed(2))}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-muted)]">Bank / UPI</span>
            <span className="font-mono">{formatCurrency(settlement.bank.toFixed(2))}</span>
          </div>
          <div className="flex justify-between gap-2 font-semibold">
            <span className="text-[var(--brown)]">Total received</span>
            <span className="font-mono text-[var(--brown)]">
              {formatCurrency(settlement.totalPaid.toFixed(2))}
            </span>
          </div>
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

      {showDelivery && (
        <div className="min-w-0">
          <label className="mb-1 block text-xs font-bold uppercase" style={labelStyle}>
            Delivery
          </label>
          <select
            value={deliveryStatus}
            disabled={disabled}
            onChange={(e) => onDeliveryStatusChange(e.target.value as InvoiceDeliveryStatus)}
            className="input-gold w-full text-sm"
          >
            {INVOICE_DELIVERY_STATUS_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
