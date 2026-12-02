import { Op, type Transaction } from "sequelize";
import { ExchangeEntry, Payment, Purchase, Sale } from "@/backend/db";
import {
  formatVoucherNumber,
  isFormattedVoucher,
  nextVoucherSequence,
  voucherHead,
  voucherYear,
} from "@/shared/voucher/parse";
import type { VoucherPrefix } from "@/shared/voucher/prefixes";

type GenerateOptions = {
  transaction?: Transaction;
  /** When set, skip this row (e.g. updating the same draft). */
  exclude?: { table: "purchase" | "sale" | "exchange" | "payment"; id: string };
};

async function collectExisting(
  prefix: string,
  yy: string,
  options?: GenerateOptions,
): Promise<string[]> {
  const pattern = `${voucherHead(prefix, yy)}%`;
  const like = { [Op.like]: pattern };

  const [purchases, sales, exchanges, payments] = await Promise.all([
    Purchase.findAll({
      attributes: ["id", "invoiceNumber"],
      where: { invoiceNumber: like },
      transaction: options?.transaction,
      raw: true,
    }),
    Sale.findAll({
      attributes: ["id", "invoiceNumber"],
      where: { invoiceNumber: like },
      transaction: options?.transaction,
      raw: true,
    }),
    ExchangeEntry.findAll({
      attributes: ["id", "voucherNumber"],
      where: { voucherNumber: like },
      transaction: options?.transaction,
      raw: true,
    }),
    Payment.findAll({
      attributes: ["id", "paymentNumber"],
      where: { paymentNumber: like },
      transaction: options?.transaction,
      raw: true,
    }),
  ]);

  const values: string[] = [];
  for (const row of purchases as Array<{ id: string; invoiceNumber: string }>) {
    if (options?.exclude?.table === "purchase" && options.exclude.id === row.id) continue;
    values.push(row.invoiceNumber);
  }
  for (const row of sales as Array<{ id: string; invoiceNumber: string }>) {
    if (options?.exclude?.table === "sale" && options.exclude.id === row.id) continue;
    values.push(row.invoiceNumber);
  }
  for (const row of exchanges as Array<{ id: string; voucherNumber: string }>) {
    if (options?.exclude?.table === "exchange" && options.exclude.id === row.id) continue;
    values.push(row.voucherNumber);
  }
  for (const row of payments as Array<{ id: string; paymentNumber: string }>) {
    if (options?.exclude?.table === "payment" && options.exclude.id === row.id) continue;
    values.push(row.paymentNumber);
  }
  return values;
}

async function voucherTaken(
  voucher: string,
  options?: GenerateOptions,
): Promise<boolean> {
  const [p, s, e, pay] = await Promise.all([
    Purchase.findOne({
      attributes: ["id"],
      where: {
        invoiceNumber: voucher,
        ...(options?.exclude?.table === "purchase"
          ? { id: { [Op.ne]: options.exclude.id } }
          : {}),
      },
      transaction: options?.transaction,
    }),
    Sale.findOne({
      attributes: ["id"],
      where: {
        invoiceNumber: voucher,
        ...(options?.exclude?.table === "sale"
          ? { id: { [Op.ne]: options.exclude.id } }
          : {}),
      },
      transaction: options?.transaction,
    }),
    ExchangeEntry.findOne({
      attributes: ["id"],
      where: {
        voucherNumber: voucher,
        ...(options?.exclude?.table === "exchange"
          ? { id: { [Op.ne]: options.exclude.id } }
          : {}),
      },
      transaction: options?.transaction,
    }),
    Payment.findOne({
      attributes: ["id"],
      where: {
        paymentNumber: voucher,
        ...(options?.exclude?.table === "payment"
          ? { id: { [Op.ne]: options.exclude.id } }
          : {}),
      },
      transaction: options?.transaction,
    }),
  ]);
  return Boolean(p || s || e || pay);
}

/**
 * Gold Shop–style voucher: PREFIX-YY-NNNN starting at 1001.
 * Shared by purchase, sale, exchange, and payments.
 */
export async function generateVoucherNumber(
  prefix: VoucherPrefix | string,
  txnDate?: string | Date | null,
  options?: GenerateOptions,
): Promise<string> {
  const normalized = String(prefix || "").trim().toUpperCase();
  if (!normalized) throw new Error("Voucher prefix is required.");

  const yy = voucherYear(txnDate);
  const existing = await collectExisting(normalized, yy, options);
  let seq = nextVoucherSequence(existing, normalized, yy);
  let voucher = formatVoucherNumber(normalized, yy, seq);

  // Collision safety (race / mixed legacy rows)
  let guard = 0;
  while (await voucherTaken(voucher, options)) {
    seq += 1;
    voucher = formatVoucherNumber(normalized, yy, seq);
    guard += 1;
    if (guard > 5000) {
      throw new Error(`Could not allocate a unique voucher for ${normalized}.`);
    }
  }

  return voucher;
}

/**
 * Keep a caller-supplied voucher only when it already matches PREFIX-YY-NNNN
 * and is free. Anything else (blank, timestamp, legacy) allocates the next
 * Gold Shop–style number.
 */
export async function resolveVoucherNumber(
  prefix: VoucherPrefix | string,
  requested: string | null | undefined,
  txnDate?: string | Date | null,
  options?: GenerateOptions,
): Promise<string> {
  const normalizedPrefix = String(prefix || "").trim().toUpperCase();
  const trimmed = String(requested || "").trim();

  if (trimmed && isFormattedVoucher(trimmed, normalizedPrefix)) {
    if (!(await voucherTaken(trimmed, options))) return trimmed;
    throw new Error(`Voucher ${trimmed} is already used.`);
  }

  return generateVoucherNumber(normalizedPrefix, txnDate, options);
}
