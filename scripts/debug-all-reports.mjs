/**
 * Smoke-test every report / ledger service against the live DB.
 * Usage: node --env-file=.env.local scripts/debug-all-reports.mjs
 */
import { sequelize } from "../src/backend/db/sequelize.ts";
import {
  getCashLedgerReport,
  getBankLedgerReport,
  getMetalLedgerReport,
} from "../src/backend/services/ledger-report-service.ts";
import {
  getPurchaseRegisterReport,
  getSalesRegisterReport,
  getCurrentStockReport,
  getSupplierWisePurchaseReport,
  getBuyerWiseSalesReport,
  getPurchaseVsSalesReport,
  getBullionProfitReport,
  getTransactionHistoryReport,
} from "../src/backend/services/report-service.ts";
import { listOutstandingMaster } from "../src/backend/services/outstanding-service.ts";
import { getDebitCreditReport } from "../src/backend/services/debit-credit-report.ts";
import { getExchangeReport } from "../src/backend/services/exchange-report-service.ts";
import {
  getRepeatCustomers,
  getMakingHistory,
} from "../src/backend/services/operational-report-service.ts";
import { getCashLedgerOpening } from "../src/backend/services/ledger-opening-service.ts";
import { getShopMoneyBalances } from "../src/backend/services/shop-money-service.ts";
import { getDashboardSnapshot } from "../src/backend/services/dashboard-service.ts";
import { getPaymentsList } from "../src/backend/services/payment-service.ts";
import { Payment } from "../src/backend/db/index.ts";

const today = new Date();
const dateTo = today.toISOString().slice(0, 10);
const from = new Date(today);
from.setDate(from.getDate() - 30);
const dateFrom = from.toISOString().slice(0, 10);
const filters = { dateFrom, dateTo };

const checks = [
  ["cash-opening", () => getCashLedgerOpening()],
  ["cash-ledger", () => getCashLedgerReport(filters)],
  ["cash-ledger-all", () => getCashLedgerReport({})],
  ["bank-ledger", () => getBankLedgerReport(filters)],
  ["bank-ledger-all", () => getBankLedgerReport({})],
  ["metal-ledger", () => getMetalLedgerReport(filters)],
  ["purchase-register", () => getPurchaseRegisterReport(filters)],
  ["sales-register", () => getSalesRegisterReport(filters)],
  ["current-stock", () => getCurrentStockReport()],
  ["supplier-wise", () => getSupplierWisePurchaseReport(filters)],
  ["buyer-wise", () => getBuyerWiseSalesReport(filters)],
  ["purchase-vs-sales", () => getPurchaseVsSalesReport(filters)],
  ["profit", () => getBullionProfitReport(filters)],
  ["transactions", () => getTransactionHistoryReport(filters)],
  ["outstanding", () => listOutstandingMaster(filters)],
  ["debit-credit", () => getDebitCreditReport(filters)],
  ["exchange", () => getExchangeReport(filters)],
  ["repeat-customers", () => getRepeatCustomers(dateFrom, dateTo)],
  ["making-history", () => getMakingHistory()],
  ["shop-money", () => getShopMoneyBalances()],
  ["payments-list", () => getPaymentsList({ limit: 20 })],
  ["dashboard", () => getDashboardSnapshot(filters)],
  [
    "expense-payments-null-party",
    async () => {
      const rows = await Payment.findAll({
        where: { voucherKind: "SHOP_EXPENSE" },
        limit: 5,
        attributes: ["id", "paymentNumber", "counterpartyId", "partyName", "amount", "paymentMode", "status"],
      });
      return { count: rows.length, sample: rows.map((r) => r.toJSON()) };
    },
  ],
];

const results = [];
for (const [name, fn] of checks) {
  const started = Date.now();
  try {
    const data = await fn();
    const ms = Date.now() - started;
    let summary = "ok";
    if (data && typeof data === "object") {
      if (Array.isArray(data)) summary = `rows=${data.length}`;
      else if ("rows" in data && Array.isArray(data.rows)) summary = `rows=${data.rows.length}`;
      else if ("payments" in data && Array.isArray(data.payments)) summary = `payments=${data.payments.length}`;
      else if ("openingBalance" in data) summary = `open=${data.openingBalance} close=${data.closingBalance}`;
      else if ("summary" in data) summary = "has-summary";
      else if ("count" in data) summary = `count=${data.count}`;
    }
    console.log(`OK   ${name.padEnd(28)} ${ms}ms  ${summary}`);
    results.push({ name, ok: true, ms, summary });
  } catch (error) {
    const ms = Date.now() - started;
    const msg = error?.parent?.message || error?.message || String(error);
    console.error(`FAIL ${name.padEnd(28)} ${ms}ms  ${msg}`);
    if (error?.stack) console.error(error.stack.split("\n").slice(0, 6).join("\n"));
    results.push({ name, ok: false, ms, error: msg });
  }
}

const failed = results.filter((r) => !r.ok);
console.log("\n---");
console.log(`Passed ${results.length - failed.length}/${results.length}`);
if (failed.length) {
  console.log("Failed:", failed.map((f) => f.name).join(", "));
  process.exitCode = 1;
}

await sequelize.close();
