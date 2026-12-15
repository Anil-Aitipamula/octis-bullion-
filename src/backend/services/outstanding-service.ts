import Decimal from "decimal.js";
import { Op } from "sequelize";
import {
  Counterparty,
  Metal,
  Payment,
  Purchase,
  Sale,
  SaleItem,
  PartySettlement,
  PartyWriteOff,
} from "../db";
import { ensureSaleItemSchema } from "@/backend/db/ensure-sale-item";
import { ensurePaymentSchema } from "@/backend/db/ensure-payment";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { cashDebitCredit, openingInRange, singleSignFromRawNet } from "@/shared/domain/outstanding-sign";
import { shopDayEnd, shopDayStart } from "@/shared/utils/dates";

export { rawCashNet, singleSignFromRawNet, sumOutstanding, cashDebitCredit, openingInRange } from "@/shared/domain/outstanding-sign";

/**
 * Outstanding Master uses the existing party formulas.
 *
 * Cash raw net is getPartyOutstanding's net:
 *   (posted sales − receipts) − (posted purchases − payments made)
 *   Positive raw net means the party owes the shop (a debit).
 *
 * Metal raw net is getPartyDualBalance's net for that metal, summed across purities:
 *   posted sale weight − posted purchase weight
 *   − settlement delivered to the party + settlement received from the party.
 *   Exchange and refine are not part of that formula.
 *   Settlement cash is already a posted payment, so it is not counted again.
 *
 * The cash screen shows one net. Positive is Debit: the party owes the business.
 * Negative is Credit: the business owes the party.
 * Opening debit and opening credit are included in that net. They do not change
 * posted invoice amounts. Shop cash and shop bank are not added to it.
 *
 * A date window limits which posted documents enter the formula. Opening
 * amounts are included when their date falls in that window. An undated
 * opening is included only on the all-dates balance.
 * Metal grams keep their existing display sign and are not converted to rupees.
 */

export type OutstandingBook = "GOLD" | "SILVER" | "CASH";

export interface OutstandingFilters {
  dateFrom?: string | null;
  dateTo?: string | null;
}

export interface OutstandingLine {
  id: string;
  date: string;
  book: OutstandingBook;
  reference: string;
  detail: string;
  amount: string;
}

export interface OutstandingRow {
  id: string;
  name: string;
  phone: string | null;
  type: "SUPPLIER" | "CUSTOMER" | "BOTH";
  isActive: boolean;
  gold: string;
  silver: string;
  cash: string;
  cashDebit: string;
  cashCredit: string;
  lines: OutstandingLine[];
}

export interface OutstandingMasterResult {
  dateFrom: string | null;
  dateTo: string | null;
  rows: OutstandingRow[];
}

interface MetalRef {
  id: string;
  type: "GOLD" | "SILVER";
}

interface SaleSource {
  id: string;
  counterpartyId?: string | null;
  invoiceNumber: string;
  date: Date | string;
  totalAmount: number | string;
  writeOffAmount?: number | string | null;
  metalId: string;
  weightGrams: number | string;
  items?: Array<{ metalId: string; weightGrams: number | string }> | null;
}

interface PurchaseSource {
  id: string;
  counterpartyId?: string | null;
  invoiceNumber: string;
  date: Date | string;
  totalAmount: number | string;
  writeOffAmount?: number | string | null;
  metalId: string;
  weightGrams: number | string;
}

interface WriteOffSource {
  id: string;
  counterpartyId: string;
  writeOffNumber: string;
  date: Date | string;
  amount: number | string;
  book: "RECEIVABLE" | "PAYABLE" | "STORE_CREDIT" | "VENDOR_CREDIT";
}

interface PaymentSource {
  id: string;
  counterpartyId: string;
  paymentNumber: string;
  date: Date | string;
  amount: number | string;
  type: "PAYMENT_MADE" | "PAYMENT_RECEIVED";
  voucherKind?: string | null;
}

interface SettlementSource {
  id: string;
  counterpartyId: string;
  settlementNumber: string;
  date: Date | string;
  metalId: string;
  metalSettledGrams: number | string;
  metalDirection: "DELIVER_TO_PARTY" | "RECEIVE_FROM_PARTY";
}

export interface OutstandingSources {
  parties: Array<{
    id: string;
    name: string;
    phone?: string | null;
    type: "SUPPLIER" | "CUSTOMER" | "BOTH";
    isActive: boolean;
    openingDebit?: string | number | null;
    openingCredit?: string | number | null;
    openingBalanceDate?: string | Date | null;
  }>;
  metals: MetalRef[];
  sales: SaleSource[];
  purchases: PurchaseSource[];
  payments: PaymentSource[];
  settlements: SettlementSource[];
  writeOffs?: WriteOffSource[];
}

function saleMetalLines(sale: SaleSource): Array<{ metalId: string; weightGrams: number | string }> {
  if (sale.items && sale.items.length > 0) {
    return sale.items.map((item) => ({ metalId: item.metalId, weightGrams: item.weightGrams }));
  }
  return [{ metalId: sale.metalId, weightGrams: sale.weightGrams }];
}

function isoDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString();
}

export function buildOutstandingRows(source: OutstandingSources): OutstandingRow[] {
  const metalType = new Map(source.metals.map((metal) => [metal.id, metal.type]));
  const rows: OutstandingRow[] = [];

  for (const party of source.parties) {
    let goldRaw = new Decimal(0);
    let silverRaw = new Decimal(0);
    let salesAmount = new Decimal(0);
    let purchaseAmount = new Decimal(0);
    let received = new Decimal(0);
    let paid = new Decimal(0);
    const lines: OutstandingLine[] = [];

    const addMetal = (metalId: string, weight: Decimal, direction: "SALE" | "PURCHASE" | "RECEIVE" | "DELIVER") => {
      const type = metalType.get(metalId);
      if (!type) return;
      const signed =
        direction === "SALE" || direction === "RECEIVE" ? weight : weight.negated();
      if (type === "GOLD") goldRaw = goldRaw.plus(signed);
      else silverRaw = silverRaw.plus(signed);
    };

    source.sales
      .filter((sale) => sale.counterpartyId === party.id)
      .forEach((sale) => {
        const netSale = new Decimal(sale.totalAmount || 0).minus(sale.writeOffAmount || 0);
        salesAmount = salesAmount.plus(netSale);
        lines.push({
          id: `sale-${sale.id}`,
          date: isoDate(sale.date),
          book: "CASH",
          reference: sale.invoiceNumber,
          detail: "Posted sale",
          amount: new Decimal(sale.totalAmount || 0).toFixed(2),
        });
        if (new Decimal(sale.writeOffAmount || 0).gt(0)) {
          lines.push({
            id: `sale-wo-${sale.id}`,
            date: isoDate(sale.date),
            book: "CASH",
            reference: sale.invoiceNumber,
            detail: "Sale write-off",
            amount: new Decimal(sale.writeOffAmount || 0).negated().toFixed(2),
          });
        }
        saleMetalLines(sale).forEach((line, index) => {
          const weight = new Decimal(line.weightGrams || 0);
          addMetal(line.metalId, weight, "SALE");
          const type = metalType.get(line.metalId);
          if (!type) return;
          lines.push({
            id: `sale-${sale.id}-metal-${index}`,
            date: isoDate(sale.date),
            book: type,
            reference: sale.invoiceNumber,
            detail: "Posted sale weight",
            amount: weight.toFixed(4),
          });
        });
      });

    source.purchases
      .filter((purchase) => purchase.counterpartyId === party.id)
      .forEach((purchase) => {
        const netPurchase = new Decimal(purchase.totalAmount || 0).minus(purchase.writeOffAmount || 0);
        purchaseAmount = purchaseAmount.plus(netPurchase);
        const weight = new Decimal(purchase.weightGrams || 0);
        addMetal(purchase.metalId, weight, "PURCHASE");
        lines.push({
          id: `purchase-${purchase.id}`,
          date: isoDate(purchase.date),
          book: "CASH",
          reference: purchase.invoiceNumber,
          detail: "Posted purchase",
          amount: new Decimal(purchase.totalAmount || 0).toFixed(2),
        });
        if (new Decimal(purchase.writeOffAmount || 0).gt(0)) {
          lines.push({
            id: `purchase-wo-${purchase.id}`,
            date: isoDate(purchase.date),
            book: "CASH",
            reference: purchase.invoiceNumber,
            detail: "Purchase write-off",
            amount: new Decimal(purchase.writeOffAmount || 0).toFixed(2),
          });
        }
        const type = metalType.get(purchase.metalId);
        if (type) {
          lines.push({
            id: `purchase-${purchase.id}-metal`,
            date: isoDate(purchase.date),
            book: type,
            reference: purchase.invoiceNumber,
            detail: "Posted purchase weight",
            amount: weight.toFixed(4),
          });
        }
      });

    source.payments
      .filter((payment) => payment.counterpartyId === party.id)
      .forEach((payment) => {
        const amount = new Decimal(payment.amount || 0);
        if (payment.type === "PAYMENT_RECEIVED") received = received.plus(amount);
        else paid = paid.plus(amount);
        const voucher = String(payment.voucherKind || "").toUpperCase();
        const num = String(payment.paymentNumber || "");
        let detail =
          payment.type === "PAYMENT_RECEIVED" ? "Payment received" : "Payment made";
        if (voucher === "CAPITAL_IN" || num.startsWith("CAP-")) detail = "Capital introduction";
        else if (voucher === "CAPITAL_OUT" || num.startsWith("DRW-")) detail = "Owner / partner drawing";
        else if (voucher === "SHOP_EXPENSE" || num.startsWith("EXP-")) detail = "Shop expense";
        lines.push({
          id: `payment-${payment.id}`,
          date: isoDate(payment.date),
          book: "CASH",
          reference: payment.paymentNumber,
          detail,
          amount: amount.toFixed(2),
        });
      });

    source.settlements
      .filter((settlement) => settlement.counterpartyId === party.id)
      .forEach((settlement) => {
        const weight = new Decimal(settlement.metalSettledGrams || 0);
        if (weight.lte(0)) return;
        addMetal(
          settlement.metalId,
          weight,
          settlement.metalDirection === "RECEIVE_FROM_PARTY" ? "RECEIVE" : "DELIVER"
        );
        const type = metalType.get(settlement.metalId);
        if (!type) return;
        lines.push({
          id: `settlement-${settlement.id}`,
          date: isoDate(settlement.date),
          book: type,
          reference: settlement.settlementNumber,
          detail:
            settlement.metalDirection === "RECEIVE_FROM_PARTY"
              ? "Settlement received from party"
              : "Settlement delivered to party",
          amount: weight.toFixed(4),
        });
      });

    (source.writeOffs || [])
      .filter((wo) => wo.counterpartyId === party.id)
      .forEach((wo) => {
        const amt = new Decimal(wo.amount || 0);
        if (amt.lte(0)) return;
        if (wo.book === "RECEIVABLE") {
          salesAmount = salesAmount.minus(amt);
        } else if (wo.book === "PAYABLE") {
          purchaseAmount = purchaseAmount.minus(amt);
        } else {
          return;
        }
        lines.push({
          id: `wo-${wo.id}`,
          date: isoDate(wo.date),
          book: "CASH",
          reference: wo.writeOffNumber,
          detail: wo.book === "RECEIVABLE" ? "Receivable write-off" : "Payable write-off",
          amount: wo.book === "RECEIVABLE" ? amt.negated().toFixed(2) : amt.toFixed(2),
        });
      });

    const openingDebit = new Decimal(party.openingDebit || 0);
    const openingCredit = new Decimal(party.openingCredit || 0);
    if (!openingDebit.isZero() || !openingCredit.isZero()) {
      lines.push({
        id: `opening-${party.id}`,
        date: isoDate(party.openingBalanceDate || "1970-01-01"),
        book: "CASH",
        reference: "Opening",
        detail: "Party opening balance",
        amount: openingDebit.minus(openingCredit).toFixed(2),
      });
    }

    const gold = singleSignFromRawNet(goldRaw);
    const silver = singleSignFromRawNet(silverRaw);
    const cashSides = cashDebitCredit({
      sales: salesAmount,
      purchases: purchaseAmount,
      received,
      paid,
      openingDebit,
      openingCredit,
    });
    const cash = cashSides.balance;
    const hasBalance = !gold.isZero() || !silver.isZero() || !cash.isZero() || lines.length > 0;
    if (!party.isActive && !hasBalance) continue;

    lines.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    rows.push({
      id: party.id,
      name: party.name,
      phone: party.phone || null,
      type: party.type,
      isActive: party.isActive,
      gold: gold.toFixed(4),
      silver: silver.toFixed(4),
      cash: cash.toFixed(2),
      cashDebit: cashSides.debit.toFixed(2),
      cashCredit: cashSides.credit.toFixed(2),
      lines,
    });
  }

  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

function dateBounds(filters: OutstandingFilters): { date?: { [key: symbol]: Date } } {
  if (!filters.dateFrom && !filters.dateTo) return {};
  const date: { [key: symbol]: Date } = {};
  if (filters.dateFrom) date[Op.gte] = shopDayStart(filters.dateFrom);
  if (filters.dateTo) date[Op.lte] = shopDayEnd(filters.dateTo);
  return { date };
}

export async function listOutstandingMaster(
  filters: OutstandingFilters = {}
): Promise<OutstandingMasterResult> {
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    throw new Error("Date from is after date to");
  }

  await Promise.all([ensureSaleItemSchema(), ensurePaymentSchema(), ensurePartyCreditSchema()]);
  const posted = { status: "POSTED" as const, ...dateBounds(filters) };

  const [parties, metals, sales, purchases, payments, settlements, writeOffs] = await Promise.all([
    Counterparty.findAll({ order: [["name", "ASC"]] }),
    Metal.findAll({ attributes: ["id", "type"] }),
    Sale.findAll({
      where: posted,
      attributes: ["id", "counterpartyId", "invoiceNumber", "date", "totalAmount", "writeOffAmount", "metalId", "weightGrams"],
      include: [{ model: SaleItem, as: "items", attributes: ["metalId", "weightGrams"] }],
    }),
    Purchase.findAll({
      where: posted,
      attributes: ["id", "counterpartyId", "invoiceNumber", "date", "totalAmount", "writeOffAmount", "metalId", "weightGrams"],
    }),
    Payment.findAll({
      where: posted,
      attributes: [
        "id",
        "counterpartyId",
        "paymentNumber",
        "date",
        "amount",
        "type",
        "voucherKind",
      ],
    }),
    PartySettlement.findAll({
      where: posted,
      attributes: ["id", "counterpartyId", "settlementNumber", "date", "metalId", "metalSettledGrams", "metalDirection"],
    }),
    PartyWriteOff.findAll({
      where: posted,
      attributes: ["id", "counterpartyId", "writeOffNumber", "date", "amount", "book"],
    }),
  ]);

  return {
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null,
    rows: buildOutstandingRows({
      parties: parties.map((party) => {
        const opening = openingInRange(party, filters);
        return {
          id: party.id,
          name: party.name,
          phone: party.phone,
          type: party.type,
          isActive: party.isActive,
          openingDebit: opening.debit.toFixed(2),
          openingCredit: opening.credit.toFixed(2),
          openingBalanceDate: party.openingBalanceDate,
        };
      }),
      metals: metals.map((metal) => ({ id: metal.id, type: metal.type })),
      sales: sales.map((sale) => {
        const withItems = sale as Sale & {
          items?: Array<{ metalId: string; weightGrams: number | string }> | null;
        };
        return {
          id: sale.id,
          counterpartyId: sale.counterpartyId,
          invoiceNumber: sale.invoiceNumber,
          date: sale.date,
          totalAmount: sale.totalAmount,
          writeOffAmount: sale.writeOffAmount,
          metalId: sale.metalId,
          weightGrams: sale.weightGrams,
          items: (withItems.items || []).map((item) => ({
            metalId: item.metalId,
            weightGrams: item.weightGrams,
          })),
        };
      }),
      purchases: purchases.map((purchase) => ({
        id: purchase.id,
        counterpartyId: purchase.counterpartyId,
        invoiceNumber: purchase.invoiceNumber,
        date: purchase.date,
        totalAmount: purchase.totalAmount,
        writeOffAmount: purchase.writeOffAmount,
        metalId: purchase.metalId,
        weightGrams: purchase.weightGrams,
      })),
      payments: payments
        .filter((payment) => Boolean(payment.counterpartyId))
        .map((payment) => ({
          id: payment.id,
          counterpartyId: payment.counterpartyId as string,
          paymentNumber: payment.paymentNumber,
          date: payment.date,
          amount: payment.amount,
          type: payment.type,
          voucherKind: payment.voucherKind,
        })),
      settlements: settlements.map((settlement) => ({
        id: settlement.id,
        counterpartyId: settlement.counterpartyId,
        settlementNumber: settlement.settlementNumber,
        date: settlement.date,
        metalId: settlement.metalId,
        metalSettledGrams: settlement.metalSettledGrams,
        metalDirection: settlement.metalDirection,
      })),
      writeOffs: writeOffs.map((wo) => ({
        id: wo.id,
        counterpartyId: wo.counterpartyId,
        writeOffNumber: wo.writeOffNumber,
        date: wo.date,
        amount: wo.amount,
        book: wo.book,
      })),
    }),
  };
}
