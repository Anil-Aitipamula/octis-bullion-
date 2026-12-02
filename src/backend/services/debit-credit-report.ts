import Decimal from "decimal.js";
import { listOutstandingMaster } from "@/backend/services/outstanding-service";

export interface DebitCreditRow {
  id: string;
  name: string;
  phone: string | null;
  type: "SUPPLIER" | "CUSTOMER" | "BOTH";
  debit: string;
  credit: string;
  balance: string;
}

export interface DebitCreditReport {
  dateFrom: string | null;
  dateTo: string | null;
  rows: DebitCreditRow[];
  totals: { debit: string; credit: string; balance: string };
}

export async function getDebitCreditReport(filters: {
  dateFrom?: string | null;
  dateTo?: string | null;
  search?: string | null;
}): Promise<DebitCreditReport> {
  const listed = await listOutstandingMaster({
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  });
  const query = (filters.search || "").trim().toLowerCase();
  const rows = listed.rows
    .filter((row) => {
      if (!query) return true;
      return row.name.toLowerCase().includes(query) || (row.phone || "").toLowerCase().includes(query);
    })
    .map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      type: row.type,
      debit: row.cashDebit,
      credit: row.cashCredit,
      balance: row.cash,
    }));

  const totals = rows.reduce(
    (sum, row) => ({
      debit: sum.debit.plus(row.debit),
      credit: sum.credit.plus(row.credit),
      balance: sum.balance.plus(row.balance),
    }),
    { debit: new Decimal(0), credit: new Decimal(0), balance: new Decimal(0) }
  );

  return {
    dateFrom: listed.dateFrom,
    dateTo: listed.dateTo,
    rows,
    totals: {
      debit: totals.debit.toFixed(2),
      credit: totals.credit.toFixed(2),
      balance: totals.balance.toFixed(2),
    },
  };
}
