import Decimal from "decimal.js";
import { AppSetting } from "@/backend/db/models/AppSetting";
import { BankAccount } from "@/backend/db/models/BankAccount";
import { Counterparty } from "@/backend/db/models/Counterparty";
import { runTransaction } from "@/backend/db";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { writeAudit } from "./audit-service";

export const CASH_LEDGER_OPENING_KEY = "cash_ledger_opening";

export type CashLedgerOpening = {
  amount: string;
  asOfDate: string | null;
};

export async function getCashLedgerOpening(): Promise<CashLedgerOpening> {
  const row = await AppSetting.findByPk(CASH_LEDGER_OPENING_KEY);
  if (!row?.value) return { amount: "0.00", asOfDate: null };
  try {
    const parsed = JSON.parse(row.value) as { amount?: string; asOfDate?: string | null };
    return {
      amount: new Decimal(parsed.amount || 0).toFixed(2),
      asOfDate: parsed.asOfDate ? String(parsed.asOfDate).slice(0, 10) : null,
    };
  } catch {
    return { amount: new Decimal(row.value || 0).toFixed(2), asOfDate: null };
  }
}

export async function setCashLedgerOpening(input: {
  amount: string | number;
  asOfDate?: string | null;
  actorId: string;
}) {
  const amount = new Decimal(input.amount || 0);
  if (!amount.isFinite()) throw new Error("Opening balance is invalid.");
  const payload: CashLedgerOpening = {
    amount: amount.toFixed(2),
    asOfDate: input.asOfDate ? String(input.asOfDate).slice(0, 10) : null,
  };
  await runTransaction(async (t) => {
    await AppSetting.upsert(
      { key: CASH_LEDGER_OPENING_KEY, value: JSON.stringify(payload) },
      { transaction: t },
    );
    await writeAudit(t, {
      entityType: "APP_SETTING",
      entityId: CASH_LEDGER_OPENING_KEY,
      action: "UPDATE",
      actorId: input.actorId,
      nextState: payload as unknown as Record<string, unknown>,
      description: `Cash ledger opening set to ₹${payload.amount}`,
    });
  });
  return payload;
}

export async function setBankLedgerOpening(input: {
  bankAccountId: string;
  amount: string | number;
  actorId: string;
}) {
  const amount = new Decimal(input.amount || 0);
  if (!amount.isFinite()) throw new Error("Opening balance is invalid.");
  return runTransaction(async (t) => {
    const account = await BankAccount.findByPk(input.bankAccountId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!account) throw new Error("Bank account not found.");
    const before = account.toJSON() as unknown as Record<string, unknown>;
    await account.update({ openingBalance: amount.toFixed(2) }, { transaction: t });
    await writeAudit(t, {
      entityType: "BANK_ACCOUNT",
      entityId: account.id,
      action: "UPDATE",
      actorId: input.actorId,
      prevState: before,
      nextState: account.toJSON() as unknown as Record<string, unknown>,
      description: `Bank opening set to ₹${amount.toFixed(2)}`,
    });
    return account;
  });
}

export async function setPartyLedgerOpening(input: {
  counterpartyId: string;
  amount: string | number;
  side: "debit" | "credit";
  asOfDate?: string | null;
  actorId: string;
}) {
  const amount = new Decimal(input.amount || 0);
  if (!amount.isFinite() || amount.isNegative()) {
    throw new Error("Opening balance must be zero or positive.");
  }
  await ensurePartyCreditSchema();
  return runTransaction(async (t) => {
    const party = await Counterparty.findByPk(input.counterpartyId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!party) throw new Error("Party not found.");
    const before = party.toJSON() as unknown as Record<string, unknown>;
    const debit = input.side === "debit" ? amount.toFixed(2) : "0.00";
    const credit = input.side === "credit" ? amount.toFixed(2) : "0.00";
    await party.update(
      {
        openingDebit: debit,
        openingCredit: credit,
        openingBalanceDate: input.asOfDate
          ? String(input.asOfDate).slice(0, 10)
          : party.openingBalanceDate,
      },
      { transaction: t },
    );
    await writeAudit(t, {
      entityType: "COUNTERPARTY",
      entityId: party.id,
      action: "UPDATE",
      actorId: input.actorId,
      prevState: before,
      nextState: party.toJSON() as unknown as Record<string, unknown>,
      description: `Party opening ${input.side} set to ₹${amount.toFixed(2)}`,
    });
    return party;
  });
}

export async function setLedgerOpening(input: {
  ledger: "cash" | "bank" | "party";
  amount: string | number;
  bankAccountId?: string | null;
  counterpartyId?: string | null;
  side?: "debit" | "credit";
  asOfDate?: string | null;
  actorId: string;
}) {
  if (input.ledger === "cash") {
    return setCashLedgerOpening({
      amount: input.amount,
      asOfDate: input.asOfDate,
      actorId: input.actorId,
    });
  }
  if (input.ledger === "bank") {
    if (!input.bankAccountId) throw new Error("Select a bank account.");
    return setBankLedgerOpening({
      bankAccountId: input.bankAccountId,
      amount: input.amount,
      actorId: input.actorId,
    });
  }
  if (!input.counterpartyId) throw new Error("Select a party.");
  return setPartyLedgerOpening({
    counterpartyId: input.counterpartyId,
    amount: input.amount,
    side: input.side || "debit",
    asOfDate: input.asOfDate,
    actorId: input.actorId,
  });
}
