"use client";

/**
 * Gold Shop TaxInvoiceBill — payment_voucher layout only.
 * Exact A4 sheet structure from Gold-Shop-Management-System/frontend/components/bills/TaxInvoiceBill.js
 */
import type { CSSProperties } from "react";
import { formatCurrency } from "@/shared/utils/helpers";
import { numberToWords } from "@/shared/print/number-to-words";
import {
  DEFAULT_BILL_PRINT_MARGINS,
  billPrintMarginCssVars,
  type BillPrintMargins,
} from "@/shared/print/bill-print-css";
import type { PaymentVoucherBill } from "@/shared/print/map-payment-voucher-to-bill";

const BILL_FONT = 'Arial, Helvetica, "Segoe UI", sans-serif';
const DATE_ONLY_ISO = /^\d{4}-\d{2}-\d{2}$/;

const cellStyle: CSSProperties = {
  border: "1px solid #000",
  padding: "4px 6px",
  fontSize: "12px",
  color: "#000",
};
const thStyle: CSSProperties = {
  ...cellStyle,
  fontWeight: 700,
  textAlign: "center",
};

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

const DEFAULT_PROFILE: ShopPrintProfile = {
  store_name: "OCTIS BULLION TRADE",
  tagline: "Bullion Trade Desk",
  footer_text: "THANK YOU",
};

function formatBillDate(source: string | Date | null | undefined): string {
  if (!source) {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  const raw =
    typeof source === "string" && DATE_ONLY_ISO.test(source.trim())
      ? `${source.trim()}T12:00:00`
      : source;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(source);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function SummaryLine({
  label,
  value,
  bold,
}: {
  label: string;
  value: number | string;
  bold?: boolean;
}) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && value === 0 && !bold) return null;
  return (
    <div
      className="bill-summary-line"
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "3px 8px",
        fontWeight: bold ? 700 : 500,
        color: "#000",
      }}
    >
      <span>{label}</span>
      <span>{typeof value === "number" ? formatCurrency(value) : value}</span>
    </div>
  );
}

type Props = {
  bill: PaymentVoucherBill;
  printRootId?: string;
  profile?: Partial<ShopPrintProfile>;
  printMargins?: BillPrintMargins;
};

export function PaymentVoucherBill({
  bill,
  printRootId = "voucher-print-root",
  profile: profileOverride,
  printMargins = DEFAULT_BILL_PRINT_MARGINS,
}: Props) {
  const profile: ShopPrintProfile = { ...DEFAULT_PROFILE, ...profileOverride };
  const voucherLines = bill.voucher_lines || [];
  const metalLabel = bill.metal_label || "Gold";
  const customer = bill.customers || { name: "—" };
  const billDate = formatBillDate(bill.bill_date || bill.created_at);
  const total = Number(bill.total_amount || 0);
  const printMarginVars = billPrintMarginCssVars(printMargins) as CSSProperties;

  return (
    <div
      id={printRootId}
      className="tax-invoice-print-root"
      style={printMarginVars}
    >
      <div
        className="tax-invoice-bill bg-white"
        style={{
          fontFamily: BILL_FONT,
          fontSize: "12px",
          color: "#000",
          fontWeight: 500,
          position: "relative",
        }}
      >
        <div className="bill-sheet bill-page-front">
          <div className="main-invoice-box" style={{ border: "1px solid #000" }}>
            {/* Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #000",
                padding: "4px 6px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "16px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.4px",
                  }}
                >
                  {bill.voucher_title || "Payment Voucher"}
                </div>
              </div>
              <div style={{ fontSize: "11px", display: "flex", gap: "16px" }}>
                {bill.bill_number && (
                  <span>
                    Voucher No {bill.bill_number}
                  </span>
                )}
                <span>Date : {billDate}</span>
              </div>
            </div>

            {/* Shop + Party */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: "16px",
                padding: "6px",
                fontSize: "11px",
                color: "#000",
              }}
            >
              <div style={{ lineHeight: "1.5" }}>
                <div
                  style={{
                    fontSize: "13px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.3px",
                  }}
                >
                  {profile.store_name}
                </div>
                {profile.tagline?.trim() && (
                  <div style={{ marginBottom: "2px" }}>{profile.tagline.trim()}</div>
                )}
                {profile.address && (
                  <div style={{ whiteSpace: "pre-wrap" }}>{profile.address}</div>
                )}
                {profile.phone && <div>Phone Number : {profile.phone}</div>}
                {profile.gstin && <div>GSTIN : {profile.gstin}</div>}
              </div>

              <div style={{ lineHeight: "1.5" }}>
                {bill.parent_voucher && (
                  <div style={{ marginBottom: "4px" }}>
                    Reference : {bill.parent_voucher}
                  </div>
                )}
                <div style={{ textTransform: "uppercase" }}>PARTY DETAILS:</div>
                <div style={{ textTransform: "uppercase", fontWeight: 700 }}>
                  {customer.name || "—"}
                </div>
                {customer.address && (
                  <div style={{ whiteSpace: "pre-wrap" }}>{customer.address}</div>
                )}
                {customer.mobile && <div>Phone Number : {customer.mobile}</div>}
              </div>
            </div>

            {/* Lines table — exact Gold Shop payment_voucher columns */}
            <table
              className="bill-items-table"
              style={{ width: "100%", borderCollapse: "collapse" }}
            >
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left", width: "20%" }}>MODE</th>
                  <th style={{ ...thStyle, textAlign: "left", width: "35%" }}>
                    VOUCHER NO.
                  </th>
                  <th style={{ ...thStyle, width: "45%" }}>AMOUNT / WEIGHT</th>
                </tr>
              </thead>
              <tbody>
                {voucherLines.map((line, idx) => (
                  <tr key={idx}>
                    <td
                      style={{
                        ...cellStyle,
                        fontWeight: 700,
                        textTransform: "capitalize",
                      }}
                    >
                      {line.mode_label}
                    </td>
                    <td
                      style={{
                        ...cellStyle,
                        fontFamily: "monospace",
                        fontSize: "11px",
                      }}
                    >
                      {line.number || "—"}
                    </td>
                    <td
                      style={{
                        ...cellStyle,
                        textAlign: "right",
                        fontWeight: 700,
                      }}
                    >
                      {line.mode === "metal"
                        ? `${line.weight.toFixed(3)}g ${metalLabel}`
                        : line.weight > 0
                          ? `${formatCurrency(line.amount)} · ${Number(line.weight).toFixed(3)}g ${metalLabel}`
                          : formatCurrency(line.amount)}
                    </td>
                  </tr>
                ))}
                {(bill.cash_amount > 0 ||
                  bill.bank_amount > 0 ||
                  bill.gold_amount > 0) && (
                  <tr>
                    <td colSpan={2} style={{ ...cellStyle, fontWeight: 700 }}>
                      TOTAL
                    </td>
                    <td
                      style={{
                        ...cellStyle,
                        textAlign: "right",
                        fontWeight: 700,
                      }}
                    >
                      {[
                        bill.cash_amount > 0
                          ? `Cash ${formatCurrency(bill.cash_amount)}`
                          : null,
                        bill.bank_amount > 0
                          ? `Bank ${formatCurrency(bill.bank_amount)}`
                          : null,
                        bill.gold_amount > 0
                          ? `${metalLabel} ${bill.gold_amount.toFixed(3)}g`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Summary */}
            <div className="bill-summary-section">
              <div style={{ display: "flex" }}>
                <div
                  style={{
                    flex: 1,
                    padding: "8px",
                    fontSize: "11px",
                    borderRight: "1px solid #000",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    {total > 0 && (
                      <>
                        <div style={{ fontWeight: 700, marginBottom: "4px" }}>
                          AMOUNT IN WORDS
                        </div>
                        <div>Rupees {numberToWords(total)}</div>
                      </>
                    )}
                    {bill.gold_amount > 0 && total <= 0 && (
                      <>
                        <div style={{ fontWeight: 700, marginBottom: "4px" }}>
                          METAL
                        </div>
                        <div>
                          {bill.gold_amount.toFixed(3)}g {metalLabel}
                        </div>
                      </>
                    )}
                  </div>
                  {bill.notes && (
                    <div style={{ marginTop: "12px", fontSize: "10px" }}>
                      <strong>Remarks:</strong> {bill.notes}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    width: "36%",
                    minWidth: "140px",
                    maxWidth: "260px",
                    flexShrink: 0,
                    fontSize: "11px",
                  }}
                >
                  {bill.cash_amount > 0 && (
                    <SummaryLine label="Cash" value={bill.cash_amount} />
                  )}
                  {bill.bank_amount > 0 && (
                    <SummaryLine label="Bank" value={bill.bank_amount} />
                  )}
                  {bill.gold_amount > 0 && (
                    <SummaryLine
                      label={metalLabel}
                      value={`${bill.gold_amount.toFixed(3)}g`}
                    />
                  )}
                  <SummaryLine
                    label="TOTAL AMOUNT"
                    value={
                      total <= 0 && bill.gold_amount > 0
                        ? `${bill.gold_amount.toFixed(3)}g ${metalLabel}`
                        : total
                    }
                    bold
                  />
                  {bill.subtotal > 0 && bill.subtotal !== total && (
                    <SummaryLine label="Invoice Total" value={bill.subtotal} />
                  )}
                  {bill.amount_paid > 0 && bill.amount_paid !== total && (
                    <SummaryLine label="Amount Paid" value={bill.amount_paid} />
                  )}
                  {(bill.balance_due > 0 ||
                    (bill.subtotal > 0 && bill.amount_paid > 0)) && (
                    <SummaryLine
                      label="Balance Due"
                      value={bill.balance_due}
                      bold
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ padding: "0 8px 8px 8px" }}>
            <div
              style={{
                display: "flex",
                marginTop: "12px",
                gap: "16px",
                fontSize: "11px",
                alignItems: "flex-start",
              }}
            >
              {profile.bank_details?.trim() && (
                <div style={{ flex: "0 1 auto", maxWidth: "50%" }}>
                  <div style={{ fontWeight: "bold", marginBottom: "4px" }}>
                    OUR BANK DETAILS
                  </div>
                  <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
                    {profile.bank_details}
                  </div>
                </div>
              )}
              {profile.terms_footer_note?.trim() && (
                <div
                  style={{
                    flex: 1,
                    marginLeft: "auto",
                    maxWidth: profile.bank_details?.trim() ? "50%" : "100%",
                    fontSize: "10px",
                    lineHeight: 1.5,
                    whiteSpace: "pre-wrap",
                    textAlign: "right",
                  }}
                >
                  {profile.terms_footer_note}
                </div>
              )}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "32px",
                fontSize: "11px",
              }}
            >
              <div style={{ textAlign: "center", width: "40%" }}>
                <div style={{ borderTop: "1px solid #000", paddingTop: "4px" }}>
                  Party Signature
                </div>
              </div>
              <div style={{ textAlign: "center", width: "40%" }}>
                <div style={{ borderTop: "1px solid #000", paddingTop: "4px" }}>
                  Authorized Signature
                </div>
                <div style={{ fontWeight: "bold", marginTop: "2px" }}>
                  {profile.store_name}
                </div>
              </div>
            </div>

            {profile.footer_text && (
              <div
                style={{
                  textAlign: "center",
                  marginTop: "12px",
                  fontWeight: 700,
                  fontSize: "12px",
                  letterSpacing: "0.3px",
                }}
              >
                {profile.footer_text}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
