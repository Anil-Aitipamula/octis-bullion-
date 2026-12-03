"use client";

import { useEffect, useMemo, useRef } from "react";
import { Printer, X } from "lucide-react";
import { PaymentVoucherBill, type ShopPrintProfile } from "@/frontend/components/payments/payment-voucher-bill";
import { printTaxInvoice } from "@/frontend/lib/print-tax-invoice";
import {
  invoiceSettlementFromSlips,
  mapVoucherToBill,
  metalContextFromSlips,
  octisSlipsToVoucherLines,
} from "@/shared/print/map-payment-voucher-to-bill";
import { PRINT_PAGE_WIDTH } from "@/shared/print/bill-print-css";
import { formatGrams } from "@/shared/utils/helpers";

export type PaymentVoucherSlip = {
  id: string;
  paymentNumber: string;
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  partyName: string;
  date: string | Date;
  amount: string;
  paymentMode: string;
  referenceNumber?: string | null;
  notes?: string | null;
  status?: "POSTED" | "CANCELLED";
  cancelReason?: string | null;
  cashDenominations?: Record<string, number> | null;
  purchase?: { invoiceNumber: string } | null;
  sale?: { invoiceNumber: string } | null;
  linkedInvoiceNumber?: string | null;
  /** Linked sale/purchase weight for bullion print */
  metalWeightGrams?: string | null;
  metalLabel?: string | null;
  invoiceTotalAmount?: string | null;
  invoiceAmountPaid?: string | null;
  invoiceBalanceDue?: string | null;
};

type Props = {
  vouchers: PaymentVoucherSlip[];
  open: boolean;
  onClose: () => void;
  /** Gold Shop SplitVoucherPrintDialog autoPrint */
  autoPrint?: boolean;
  shopProfile?: Partial<ShopPrintProfile>;
  zIndex?: number;
};

/**
 * Gold Shop SplitVoucherPrintDialog — A4 TaxInvoice payment voucher preview + print.
 */
export function PaymentVoucherSlipDialog({
  vouchers,
  open,
  onClose,
  autoPrint = false,
  shopProfile,
  zIndex = 100,
}: Props) {
  const ranInitialAction = useRef(false);
  const printRootId = "voucher-print-root";

  const title = useMemo(() => {
    if (!vouchers.length) return "Payment Voucher";
    const allMetal = vouchers.every(
      (v) => String(v.paymentMode || "").toUpperCase() === "METAL",
    );
    if (allMetal) {
      const allOut = vouchers.every((v) => v.type === "PAYMENT_RECEIVED");
      return allOut ? "Metal Delivery Receipt" : "Metal Receipt";
    }
    const allReceipt = vouchers.every((v) => v.type === "PAYMENT_RECEIVED");
    const allPay = vouchers.every((v) => v.type === "PAYMENT_MADE");
    if (allReceipt) return "Money Receipt";
    if (allPay) return "Payment Voucher";
    return "Payment Voucher";
  }, [vouchers]);

  const partyName = vouchers[0]?.partyName || "";
  const parentVoucher =
    vouchers[0]?.linkedInvoiceNumber ||
    vouchers[0]?.purchase?.invoiceNumber ||
    vouchers[0]?.sale?.invoiceNumber ||
    null;
  const bill = useMemo(() => {
    if (!open || !vouchers.length) return null;
    const { metalLabel, metalWeightGrams } = metalContextFromSlips(vouchers);
    const settlement = invoiceSettlementFromSlips(vouchers);
    const noteParts = vouchers.map((v) => v.notes).filter(Boolean) as string[];
    if (metalWeightGrams > 0) {
      noteParts.unshift(`Weight ${formatGrams(metalWeightGrams)} · ${metalLabel}`);
    }
    const mapped = mapVoucherToBill({
      vouchers: octisSlipsToVoucherLines(vouchers),
      partyName,
      parentVoucher,
      date: vouchers[0]?.date || null,
      title,
      metalLabel,
      description: noteParts.join(" · "),
      ...settlement,
    });
    // Surface invoice metal weight in the Gold Shop metal summary even for cash/bank REC/PAY.
    if (metalWeightGrams > 0 && mapped.metal_total_grams <= 0) {
      mapped.metal_total_grams = metalWeightGrams;
      mapped.gold_amount = metalWeightGrams;
    }
    return mapped;
  }, [open, vouchers, partyName, parentVoucher, title]);

  const printTitle = bill?.voucher_title || title || "Voucher";

  useEffect(() => {
    if (!open || !bill || ranInitialAction.current || !autoPrint) return;
    const timer = window.setTimeout(() => {
      const root = document.getElementById(printRootId);
      if (!root) return;
      printTaxInvoice(root, printTitle);
      ranInitialAction.current = true;
    }, 350);
    return () => window.clearTimeout(timer);
  }, [open, bill, autoPrint, printTitle]);

  useEffect(() => {
    if (!open) ranInitialAction.current = false;
  }, [open]);

  if (!open || !vouchers.length || !bill) return null;

  function handlePrint() {
    const root = document.getElementById(printRootId);
    if (root) printTaxInvoice(root, printTitle, { onAfterPrint: () => onClose?.() });
    else onClose?.();
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div
        className="no-print-modal flex w-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        style={{
          maxWidth: PRINT_PAGE_WIDTH,
          maxHeight: "min(95vh, calc(100dvh - 2rem))",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="z-10 flex flex-shrink-0 items-center justify-between border-b bg-white px-4 py-3">
          <h3 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {printTitle} — {bill.bill_number || "Preview"}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="btn-gold flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold"
            >
              <Printer size={14} /> Print
            </button>
            <button type="button" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--cream)]/40 p-4">
          <PaymentVoucherBill
            bill={bill}
            printRootId={printRootId}
            profile={shopProfile}
          />
        </div>
      </div>
    </div>
  );
}
