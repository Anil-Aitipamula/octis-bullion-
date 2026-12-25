"use client";

/**
 * A4 Tax Invoice layout (Sales / Purchase / Exchange) — matches shop invoice sheet.
 */
import type { CSSProperties } from "react";
import { formatCurrency } from "@/shared/utils/helpers";
import { numberToWords } from "@/shared/print/number-to-words";
import {
  DEFAULT_BILL_PRINT_MARGINS,
  billPrintMarginCssVars,
  type BillPrintMargins,
} from "@/shared/print/bill-print-css";
import type { TaxInvoiceBillData } from "@/shared/print/tax-invoice";
import { splitRupeesPaise, splitWeightGrams } from "@/shared/print/bill-amount-weight";
import type { ShopPrintProfile } from "@/frontend/components/payments/payment-voucher-bill";
import { DEFAULT_SHOP_PRINT_PROFILE } from "@/shared/print/shop-print-profile";

const BILL_FONT = 'Arial, Helvetica, "Segoe UI", sans-serif';
const DATE_ONLY_ISO = /^\d{4}-\d{2}-\d{2}$/;

const cellStyle: CSSProperties = {
  border: "1px solid #000",
  padding: "4px 6px",
  fontSize: "11px",
  color: "#000",
};
const thStyle: CSSProperties = {
  ...cellStyle,
  fontWeight: 700,
  textAlign: "center",
  fontSize: "11px",
};

const DEFAULT_PROFILE: ShopPrintProfile = {
  ...DEFAULT_SHOP_PRINT_PROFILE,
  footer_text: DEFAULT_SHOP_PRINT_PROFILE.footer_text || "PREMIUM BULLION TRADE",
};

function formatBillDate(source: string | Date | null | undefined): string {
  if (!source) {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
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
    timeZone: "Asia/Kolkata",
  });
}

function SummaryLine({
  label,
  value,
  bold,
  negative,
}: {
  label: string;
  value: number | string;
  bold?: boolean;
  negative?: boolean;
}) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && value === 0 && !bold && !negative) return null;
  const display =
    typeof value === "number"
      ? negative
        ? `-${formatCurrency(Math.abs(value))}`
        : formatCurrency(value)
      : value;
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "2px 6px",
        fontWeight: bold ? 700 : 500,
        color: "#000",
        fontSize: "11px",
      }}
    >
      <span>{label}</span>
      <span style={{ fontFamily: "monospace" }}>{display}</span>
    </div>
  );
}

type Props = {
  bill: TaxInvoiceBillData;
  printRootId?: string;
  profile?: Partial<ShopPrintProfile>;
  printMargins?: BillPrintMargins;
};

export function TaxInvoiceBill({
  bill,
  printRootId = "tax-invoice-print-root",
  profile: profileOverride,
  printMargins = DEFAULT_BILL_PRINT_MARGINS,
}: Props) {
  const profile: ShopPrintProfile = { ...DEFAULT_PROFILE, ...profileOverride };
  const billDate = formatBillDate(bill.bill_date);
  const printMarginVars = billPrintMarginCssVars(printMargins) as CSSProperties;
  const showGst = bill.cgst_amount > 0 || bill.sgst_amount > 0;

  return (
    <div id={printRootId} className="tax-invoice-print-root" style={printMarginVars}>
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
                padding: "6px 8px",
              }}
            >
              <div
                style={{
                  fontSize: "16px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.4px",
                }}
              >
                {bill.title}
              </div>
              <div style={{ fontSize: "11px", display: "flex", gap: "18px" }}>
                <span>
                  {bill.title.includes("EXCHANGE") ? "Voucher" : "Invoice"} No :{" "}
                  <strong>{bill.bill_number}</strong>
                </span>
                <span>Date : {billDate}</span>
              </div>
            </div>

            {/* Shop + Party */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1.2fr 1fr",
                gap: "12px",
                padding: "8px",
                fontSize: "11px",
                borderBottom: "1px solid #000",
              }}
            >
              <div style={{ lineHeight: 1.45 }}>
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
                {profile.tagline?.trim() && <div>{profile.tagline.trim()}</div>}
                {profile.address && (
                  <div style={{ whiteSpace: "pre-wrap" }}>{profile.address}</div>
                )}
                {profile.phone && <div>Phone Number : {profile.phone}</div>}
                {profile.gstin && <div>GSTIN : {profile.gstin}</div>}
              </div>
              <div style={{ lineHeight: 1.45 }}>
                <div style={{ textTransform: "uppercase", fontWeight: 700 }}>
                  {bill.title.includes("PURCHASE") ? "Supplier" : "Customer"} Details
                </div>
                <div style={{ textTransform: "uppercase", fontWeight: 700, marginTop: 2 }}>
                  {bill.party_name}
                </div>
                {bill.party_address && (
                  <div style={{ whiteSpace: "pre-wrap" }}>{bill.party_address}</div>
                )}
                {bill.party_phone && <div>Phone Number : {bill.party_phone}</div>}
              </div>
            </div>

            {/* Line items — matches shop GOLD PURCHASE / SALE bill columns */}
            <table
              className="bill-items-table"
              style={{ width: "100%", borderCollapse: "collapse" }}
            >
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: "6%" }} rowSpan={2}>
                    S.No.
                  </th>
                  <th style={{ ...thStyle, textAlign: "left", width: "30%" }} rowSpan={2}>
                    Description
                  </th>
                  <th style={{ ...thStyle, width: "16%" }} colSpan={2}>
                    Gross Weight
                  </th>
                  <th style={{ ...thStyle, width: "10%" }} rowSpan={2}>
                    HSN
                  </th>
                  <th style={{ ...thStyle, width: "12%" }} rowSpan={2}>
                    Rate
                  </th>
                  <th style={{ ...thStyle, width: "16%" }} colSpan={2}>
                    Total
                  </th>
                </tr>
                <tr>
                  <th style={{ ...thStyle, width: "8%", fontSize: 10 }}>Gr.</th>
                  <th style={{ ...thStyle, width: "8%", fontSize: 10 }}>M.Gr.</th>
                  <th style={{ ...thStyle, width: "8%", fontSize: 10 }}>Rs.</th>
                  <th style={{ ...thStyle, width: "8%", fontSize: 10 }}>Ps.</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((line, idx) => {
                  const wt = splitWeightGrams(line.weightGrams);
                  const money = splitRupeesPaise(line.amount);
                  return (
                    <tr key={idx}>
                      <td style={{ ...cellStyle, textAlign: "center", fontFamily: "monospace" }}>
                        {idx + 1}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "left" }}>{line.description}</td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontFamily: "monospace",
                        }}
                      >
                        {wt.grams > 0 || wt.milligrams > 0 ? wt.grams : "—"}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontFamily: "monospace",
                        }}
                      >
                        {wt.grams > 0 || wt.milligrams > 0 ? wt.milligrams : "—"}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "center" }}>{line.hsn || "7113"}</td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontFamily: "monospace",
                        }}
                      >
                        {line.rate > 0 ? formatCurrency(line.rate) : "—"}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontFamily: "monospace",
                          fontWeight: 700,
                        }}
                      >
                        {money.rupees}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontFamily: "monospace",
                          fontWeight: 700,
                        }}
                      >
                        {String(money.paise).padStart(2, "0")}
                      </td>
                    </tr>
                  );
                })}
                {(() => {
                  const grand = splitRupeesPaise(bill.net_payable || bill.gross_amount);
                  const totalWt = splitWeightGrams(
                    bill.items.reduce((s, l) => s + (l.weightGrams || 0), 0),
                  );
                  return (
                    <tr>
                      <td style={{ ...cellStyle, fontWeight: 700 }} colSpan={2}>
                        GRAND TOTAL
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontWeight: 700,
                          fontFamily: "monospace",
                        }}
                      >
                        {totalWt.grams > 0 || totalWt.milligrams > 0 ? totalWt.grams : "—"}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontWeight: 700,
                          fontFamily: "monospace",
                        }}
                      >
                        {totalWt.grams > 0 || totalWt.milligrams > 0 ? totalWt.milligrams : "—"}
                      </td>
                      <td style={cellStyle} />
                      <td style={cellStyle} />
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontWeight: 700,
                          fontFamily: "monospace",
                        }}
                      >
                        {grand.rupees}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          fontWeight: 700,
                          fontFamily: "monospace",
                        }}
                      >
                        {String(grand.paise).padStart(2, "0")}
                      </td>
                    </tr>
                  );
                })()}
              </tbody>
            </table>

            {/* Summary split */}
            <div style={{ display: "flex", borderTop: "1px solid #000", minHeight: 160 }}>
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
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>AMOUNT IN WORDS</div>
                  <div>Rupees {numberToWords(bill.net_payable)}</div>
                  {bill.payment_mode_label && (
                    <div style={{ marginTop: 10 }}>
                      <strong>Payment Mode:</strong> {bill.payment_mode_label}
                    </div>
                  )}
                  {bill.exchange_note && (
                    <div style={{ marginTop: 8, fontSize: 10 }}>
                      <strong>Exchange:</strong> {bill.exchange_note}
                    </div>
                  )}
                  {bill.notes && (
                    <div style={{ marginTop: 8, fontSize: 10 }}>
                      <strong>Remarks:</strong> {bill.notes}
                    </div>
                  )}
                </div>
                {profile.bank_details?.trim() && (
                  <div style={{ marginTop: 12, fontSize: 10 }}>
                    <div style={{ fontWeight: 700, marginBottom: 2 }}>OUR BANK DETAILS</div>
                    <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                      {profile.bank_details}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ width: "42%", minWidth: 170, padding: "4px 0" }}>
                <SummaryLine label="Gross Amount" value={bill.gross_amount} />
                {showGst && (
                  <>
                    <SummaryLine label="Taxable Value" value={bill.taxable_value} />
                    <SummaryLine
                      label={`CGST @ ${bill.cgst_pct}%`}
                      value={bill.cgst_amount}
                    />
                    <SummaryLine
                      label={`SGST @ ${bill.sgst_pct}%`}
                      value={bill.sgst_amount}
                    />
                  </>
                )}
                <SummaryLine label="GRAND TOTAL" value={bill.net_payable} bold />
                {bill.metal_exchange_amount !== 0 && (
                  <SummaryLine
                    label="Metal Exchange"
                    value={bill.metal_exchange_amount}
                    negative={bill.metal_exchange_amount < 0}
                  />
                )}
                {bill.metal_exchange_amount !== 0 && (
                  <SummaryLine
                    label="Balance After Adjustments"
                    value={bill.balance_after_adjustments}
                    bold
                  />
                )}
                {bill.cash_amount > 0 && (
                  <SummaryLine label="Cash" value={bill.cash_amount} />
                )}
                {bill.bank_amount > 0 && (
                  <SummaryLine label="Bank / UPI" value={bill.bank_amount} />
                )}
                {bill.total_received > 0 && (
                  <SummaryLine label="Total Received" value={bill.total_received} bold />
                )}
                <SummaryLine label="Balance Due" value={bill.balance_due} bold />
                <SummaryLine label="ChqNo" value={bill.cheque_no || "—"} />
              </div>
            </div>
          </div>

          <div style={{ padding: "8px" }}>
            {profile.terms_footer_note?.trim() && (
              <div style={{ fontSize: 10, marginBottom: 16 }}>
                {profile.terms_footer_note}
              </div>
            )}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 24,
                fontSize: 11,
              }}
            >
              <div style={{ textAlign: "center", width: "40%" }}>
                <div style={{ borderTop: "1px solid #000", paddingTop: 4 }}>
                  Signature Of the Customer
                </div>
              </div>
              <div style={{ textAlign: "center", width: "40%" }}>
                <div style={{ borderTop: "1px solid #000", paddingTop: 4 }}>
                  Authorized Signature
                </div>
                <div style={{ fontWeight: 700, marginTop: 2 }}>{profile.store_name}</div>
              </div>
            </div>
            {profile.footer_text && (
              <div
                style={{
                  textAlign: "center",
                  marginTop: 14,
                  fontWeight: 700,
                  fontSize: 12,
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
