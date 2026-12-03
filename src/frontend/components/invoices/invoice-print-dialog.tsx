"use client";

import { useEffect, useRef } from "react";
import { Printer, X } from "lucide-react";
import {
  TaxInvoiceBill,
} from "@/frontend/components/invoices/tax-invoice-bill";
import type { ShopPrintProfile } from "@/frontend/components/payments/payment-voucher-bill";
import { printTaxInvoice } from "@/frontend/lib/print-tax-invoice";
import { PRINT_PAGE_WIDTH } from "@/shared/print/bill-print-css";
import type { TaxInvoiceBillData } from "@/shared/print/tax-invoice";

type Props = {
  bill: TaxInvoiceBillData | null;
  open: boolean;
  onClose: () => void;
  autoPrint?: boolean;
  shopProfile?: Partial<ShopPrintProfile>;
  zIndex?: number;
};

export function InvoicePrintDialog({
  bill,
  open,
  onClose,
  autoPrint = false,
  shopProfile,
  zIndex = 100,
}: Props) {
  const ranInitialAction = useRef(false);
  const printRootId = "tax-invoice-print-root";
  const printTitle = bill?.title || "Invoice";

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

  if (!open || !bill) return null;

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
            {printTitle} — {bill.bill_number}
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
          <TaxInvoiceBill bill={bill} printRootId={printRootId} profile={shopProfile} />
        </div>
      </div>
    </div>
  );
}
