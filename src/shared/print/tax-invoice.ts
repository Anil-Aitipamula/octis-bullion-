import Decimal from "decimal.js";
import { calculateSaleLineBilling } from "@/shared/utils/sale-billing";
import { invoicePrintSettlement } from "@/shared/print/invoice-voucher-print";

export type TaxInvoiceLine = {
  description: string;
  pcs: number;
  hsn: string;
  /** Display rate (₹/g or unit rate) */
  rate: number;
  amount: number;
  /** Optional weight shown in description context */
  weightGrams?: number;
};

export type TaxInvoiceBillData = {
  bill_type: "tax_invoice";
  title: string;
  bill_number: string;
  bill_date: string | Date | null;
  party_name: string;
  party_phone?: string | null;
  party_address?: string | null;
  notes?: string | null;
  payment_mode_label?: string | null;
  items: TaxInvoiceLine[];
  total_pcs: number;
  gross_amount: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  cgst_pct: number;
  sgst_pct: number;
  net_payable: number;
  metal_exchange_amount: number;
  balance_after_adjustments: number;
  cash_amount: number;
  bank_amount: number;
  total_received: number;
  balance_due: number;
  cheque_no?: string | null;
  exchange_note?: string | null;
};

function num(v: string | number | null | undefined): number {
  const n = parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n : 0;
}

function money(v: string | number | Decimal | null | undefined): Decimal {
  try {
    const d = v instanceof Decimal ? v : new Decimal(v || 0);
    return d.isFinite() ? d.toDecimalPlaces(2) : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

/** Jewellery / ornaments HSN used on shop purchase–sale bills (7113). */
export const DEFAULT_INVOICE_HSN = "7113";

function hsnForMetal(metalNameOrCode?: string | null): string {
  const s = String(metalNameOrCode || "").toLowerCase();
  // Unwrought bullion codes when clearly fine metal-only; otherwise jewellery HSN 7113.
  if (s.includes("bar") || s.includes("coin") || s.includes("biscuit") || s.includes("dore")) {
    if (s.includes("silver") || s === "ag") return "7106";
    return "7108";
  }
  return DEFAULT_INVOICE_HSN;
}

function paymentModeLabel(mode?: string | null): string {
  const m = String(mode || "").toUpperCase();
  if (!m || m === "OTHER") return "Cash/Bank";
  if (m.includes("BANK") || m === "UPI" || m === "RTGS_NEFT" || m === "CARD") return "Bank/UPI";
  if (m === "CASH") return "Cash";
  if (m === "METAL") return "Metal";
  return m;
}

/** Intra-state print split: CGST = SGST = gstAmount / 2; pct each = gstPct / 2. */
function gstPrintSplit(gstPct: Decimal, gstAmount: Decimal) {
  const halfAmt = gstAmount.dividedBy(2).toDecimalPlaces(2);
  const halfPct = gstPct.dividedBy(2).toDecimalPlaces(2);
  return {
    cgst_amount: halfAmt.toNumber(),
    sgst_amount: gstAmount.minus(halfAmt).toDecimalPlaces(2).toNumber(),
    cgst_pct: halfPct.toNumber(),
    sgst_pct: halfPct.toNumber(),
  };
}

export function mapSaleToTaxInvoice(opts: {
  invoiceNumber: string;
  date: string | Date | null;
  buyerName: string;
  buyerContact?: string | null;
  paymentMode?: string | null;
  notes?: string | null;
  totalAmount: string | number;
  amountPaid?: string | number | null;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  header?: {
    metalName?: string;
    metalCode?: string;
    purityLabel?: string;
    weightGrams?: string | number;
    ratePerGram?: string | number;
    makingCharge?: string | number | null;
    totalAmount?: string | number;
  };
  items?: Array<{
    itemName?: string | null;
    itemCode?: string | null;
    metalName?: string;
    metalCode?: string;
    purityLabel?: string;
    weightGrams?: string | number;
    ratePerGram?: string | number;
    makingCharge?: string | number | null;
    wastage?: string | number | null;
    otherCharges?: string | number | null;
    discountAmount?: string | number | null;
    gstPct?: string | number | null;
    gstAmount?: string | number | null;
    totalAmount?: string | number;
    quantity?: string | number | null;
  }>;
}): TaxInvoiceBillData {
  const lines: TaxInvoiceLine[] = [];
  let taxable = new Decimal(0);
  let gstTotal = new Decimal(0);
  let gstPctAcc = new Decimal(0);
  const sourceItems = opts.items?.length
    ? opts.items
    : opts.header
      ? [
          {
            itemName: null,
            metalName: opts.header.metalName,
            metalCode: opts.header.metalCode,
            purityLabel: opts.header.purityLabel,
            weightGrams: opts.header.weightGrams,
            ratePerGram: opts.header.ratePerGram,
            makingCharge: opts.header.makingCharge,
            totalAmount: opts.header.totalAmount || opts.totalAmount,
            quantity: 1,
          },
        ]
      : [];

  for (const item of sourceItems) {
    const billing = calculateSaleLineBilling({
      weightGrams: item.weightGrams,
      ratePerGram: item.ratePerGram,
      makingCharge: item.makingCharge,
      wastage: item.wastage,
      otherCharges: item.otherCharges,
      discountAmount: item.discountAmount,
      gstPct: item.gstPct,
      gstAmount: item.gstAmount,
    });
    taxable = taxable.plus(billing.subtotal);
    gstTotal = gstTotal.plus(billing.gstAmount);
    if (billing.gstPct.gt(gstPctAcc)) gstPctAcc = billing.gstPct;
    const weight = num(item.weightGrams);
    const metalBits = [item.metalName, item.purityLabel].filter(Boolean).join(" ");
    const name = (item.itemName || "").trim() || metalBits || "Bullion";
    const code = (item.itemCode || "").trim();
    const codePart = code
      ? ` (${code}${metalBits && item.itemName ? ` · ${metalBits}` : ""})`
      : metalBits && item.itemName
        ? ` (${metalBits})`
        : "";
    const amount = billing.subtotal.gt(0)
      ? billing.subtotal.toNumber()
      : num(item.totalAmount);
    lines.push({
      description: `${name}${codePart}`.trim(),
      pcs: Math.max(1, Math.round(num(item.quantity) || 1)),
      hsn: hsnForMetal(item.itemName || item.metalName || item.metalCode),
      rate: num(item.ratePerGram),
      amount,
      weightGrams: weight > 0 ? weight : undefined,
    });
  }

  const net = taxable.plus(gstTotal);
  const gross = net.gt(0) ? net.toNumber() : num(opts.totalAmount);
  const taxableValue = taxable.gt(0) ? taxable.toNumber() : gross;
  const split = gstPrintSplit(gstPctAcc, gstTotal);
  const settlement = invoicePrintSettlement({
    invoiceTotal: opts.totalAmount,
    amountPaid: opts.amountPaid,
  });
  const cash = money(opts.cashAmount);
  const bank = money(opts.bankAmount);
  let totalReceived = cash.plus(bank);
  if (totalReceived.lte(0)) totalReceived = money(opts.amountPaid);

  return {
    bill_type: "tax_invoice",
    title: "SALES INVOICE",
    bill_number: opts.invoiceNumber,
    bill_date: opts.date,
    party_name: opts.buyerName || "—",
    party_phone: opts.buyerContact || null,
    notes: opts.notes || null,
    payment_mode_label: paymentModeLabel(opts.paymentMode),
    items: lines,
    total_pcs: lines.reduce((s, l) => s + l.pcs, 0),
    gross_amount: gross,
    taxable_value: taxableValue,
    ...split,
    net_payable: gross,
    metal_exchange_amount: 0,
    balance_after_adjustments: gross,
    cash_amount: cash.toNumber(),
    bank_amount: bank.toNumber(),
    total_received: totalReceived.toNumber(),
    balance_due: num(settlement.invoiceBalanceDue),
    cheque_no: null,
    exchange_note: null,
  };
}

export function mapPurchaseToTaxInvoice(opts: {
  invoiceNumber: string;
  date: string | Date | null;
  supplierName: string;
  supplierContact?: string | null;
  paymentMode?: string | null;
  notes?: string | null;
  totalAmount: string | number;
  amountPaid?: string | number | null;
  cashAmount?: string | number | null;
  bankAmount?: string | number | null;
  metalName?: string;
  metalCode?: string;
  purityLabel?: string;
  itemCode?: string | null;
  itemName?: string | null;
  weightGrams?: string | number;
  ratePerGram?: string | number;
  makingCharge?: string | number | null;
  wastage?: string | number | null;
  discountAmount?: string | number | null;
  gstPct?: string | number | null;
  gstAmount?: string | number | null;
}): TaxInvoiceBillData {
  const weight = num(opts.weightGrams);
  const rate = num(opts.ratePerGram);
  const billing = calculateSaleLineBilling({
    weightGrams: opts.weightGrams,
    ratePerGram: opts.ratePerGram,
    makingCharge: opts.makingCharge,
    wastage: opts.wastage,
    discountAmount: opts.discountAmount,
    gstPct: opts.gstPct,
    gstAmount: opts.gstAmount,
  });
  const taxable = billing.subtotal;
  const net = billing.lineTotal;
  const gross = net.gt(0) ? net.toNumber() : num(opts.totalAmount);
  const split = gstPrintSplit(billing.gstPct, billing.gstAmount);
  const metalBits = [opts.metalName, opts.purityLabel].filter(Boolean).join(" ");
  const name = (opts.itemName || "").trim() || metalBits || "Bullion";
  const code = (opts.itemCode || "").trim();
  const description = [
    name,
    code ? `(${code})` : null,
    metalBits && opts.itemName ? metalBits : null,
  ]
    .filter(Boolean)
    .join(" ");
  const settlement = invoicePrintSettlement({
    invoiceTotal: opts.totalAmount,
    amountPaid: opts.amountPaid,
  });
  const cash = money(opts.cashAmount);
  const bank = money(opts.bankAmount);
  let totalReceived = cash.plus(bank);
  if (totalReceived.lte(0)) totalReceived = money(opts.amountPaid);

  return {
    bill_type: "tax_invoice",
    title: "PURCHASE INVOICE",
    bill_number: opts.invoiceNumber,
    bill_date: opts.date,
    party_name: opts.supplierName || "—",
    party_phone: opts.supplierContact || null,
    notes: opts.notes || null,
    payment_mode_label: paymentModeLabel(opts.paymentMode),
    items: [
      {
        description: description.trim(),
        pcs: 1,
        hsn: hsnForMetal(opts.itemName || opts.metalName || opts.metalCode),
        rate,
        amount: taxable.gt(0) ? taxable.toNumber() : gross,
        weightGrams: weight > 0 ? weight : undefined,
      },
    ],
    total_pcs: 1,
    gross_amount: gross,
    taxable_value: taxable.gt(0) ? taxable.toNumber() : gross,
    ...split,
    net_payable: gross,
    metal_exchange_amount: 0,
    balance_after_adjustments: gross,
    cash_amount: cash.toNumber(),
    bank_amount: bank.toNumber(),
    total_received: totalReceived.toNumber(),
    balance_due: num(settlement.invoiceBalanceDue),
    cheque_no: null,
    exchange_note: null,
  };
}

export function mapExchangeToTaxInvoice(opts: {
  voucherNumber: string;
  date: string | Date | null;
  partyName: string;
  contactNumber?: string | null;
  metalName?: string;
  paymentMode?: string | null;
  mode?: string | null;
  grossWeight?: string | number;
  fineWeight?: string | number;
  targetFineWeight?: string | number;
  purchaseReceipt?: string | number | null;
  sellReceipt?: string | number | null;
  gstPct?: string | number | null;
  gstAmount?: string | number | null;
  items?: Array<{
    itemName?: string | null;
    itemCode?: string | null;
    grossWeight?: string | number;
    fineWeight?: string | number;
    touch?: string | number;
    actualTouch?: string | number;
    metalValue?: string | number | null;
  }>;
}): TaxInvoiceBillData {
  const lines: TaxInvoiceLine[] = (opts.items || []).map((item) => {
    const gross = num(item.grossWeight);
    const fine = num(item.fineWeight);
    const touch = num(item.actualTouch || item.touch);
    const name = (item.itemName || "").trim() || opts.metalName || "Exchange metal";
    const code = (item.itemCode || "").trim();
    const bits = [
      code ? `(${code})` : null,
      touch > 0 ? `@ ${touch.toFixed(2)}%` : null,
      fine > 0 ? `Fine ${fine.toFixed(3)}g` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      description: bits ? `${name} — ${bits}` : name,
      pcs: 1,
      hsn: hsnForMetal(item.itemName || opts.metalName),
      rate: 0,
      amount: num(item.metalValue),
      weightGrams: gross > 0 ? gross : fine > 0 ? fine : undefined,
    };
  });

  if (lines.length === 0) {
    const fine = num(opts.fineWeight);
    const target = num(opts.targetFineWeight);
    const gross = num(opts.grossWeight);
    lines.push({
      description: `${opts.metalName || "Metal"} exchange — Fine ${fine.toFixed(3)}g / Ex. ${target.toFixed(3)}g`,
      pcs: 1,
      hsn: hsnForMetal(opts.metalName),
      rate: 0,
      amount: Math.max(num(opts.purchaseReceipt), num(opts.sellReceipt)),
      weightGrams: gross > 0 ? gross : fine || undefined,
    });
  }

  const purchase = money(opts.purchaseReceipt);
  const sell = money(opts.sellReceipt);
  const net = sell.minus(purchase);
  const gstAmt = money(opts.gstAmount);
  const gstPct = money(opts.gstPct);
  const due = Decimal.max(sell, purchase);
  const taxable = Decimal.max(due.minus(gstAmt), 0);
  const split = gstPrintSplit(gstPct, gstAmt);
  const gross = lines.reduce((s, l) => s + l.amount, 0) || Math.abs(net.toNumber()) || due.toNumber();
  const received = sell.gt(0) ? sell : purchase;
  const exchangeNote = [
    fineNote(opts.fineWeight, "Received fine"),
    fineNote(opts.targetFineWeight, "Ex. fine"),
    purchase.gt(0) ? `Purchase settlement ₹${purchase.toFixed(2)}` : null,
    sell.gt(0) ? `Sell settlement ₹${sell.toFixed(2)}` : null,
    gstAmt.gt(0) ? `GST ₹${gstAmt.toFixed(2)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    bill_type: "tax_invoice",
    title: "EXCHANGE INVOICE",
    bill_number: opts.voucherNumber,
    bill_date: opts.date,
    party_name: opts.partyName || "—",
    party_phone: opts.contactNumber || null,
    notes: null,
    payment_mode_label: paymentModeLabel(opts.paymentMode),
    items: lines,
    total_pcs: lines.reduce((s, l) => s + l.pcs, 0),
    gross_amount: due.gt(0) ? due.toNumber() : gross,
    taxable_value: taxable.gt(0) ? taxable.toNumber() : gross,
    ...split,
    net_payable: due.gt(0) ? due.toNumber() : Math.abs(net.toNumber()) || gross,
    metal_exchange_amount: purchase.gt(0) ? -purchase.toNumber() : 0,
    balance_after_adjustments: Math.abs(net.toNumber()) || gross,
    cash_amount: String(opts.paymentMode || "").toUpperCase() === "CASH" ? received.toNumber() : 0,
    bank_amount:
      String(opts.paymentMode || "").toUpperCase() !== "CASH" && received.gt(0)
        ? received.toNumber()
        : 0,
    total_received: received.toNumber(),
    balance_due: 0,
    cheque_no: null,
    exchange_note: exchangeNote || null,
  };
}

function fineNote(v: string | number | null | undefined, label: string): string | null {
  const n = num(v);
  return n > 0 ? `${label}: ${n.toFixed(3)}g` : null;
}
