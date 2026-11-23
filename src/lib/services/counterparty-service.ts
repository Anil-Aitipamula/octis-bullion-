/**
 * CounterpartyService — B2
 *
 * Manages Suppliers, Customers, and Both (dual-role counterparties).
 * Enforces:
 *   - ADMIN can create, update, activate/deactivate
 *   - STAFF can read/list
 *   - Soft-deactivation (never destructive delete)
 *   - Full audit logging
 */

import Decimal from "decimal.js";
import { Op, type Transaction } from "sequelize";
import { Counterparty } from "@/lib/db/models/Counterparty";
import type { PartyKind } from "@/lib/db/models/Counterparty";
import { Purchase } from "@/lib/db/models/Purchase";
import { Sale } from "@/lib/db/models/Sale";
import { runTransaction } from "@/lib/db";
import { writeAudit } from "./audit-service";
import { UnauthorizedError } from "./stock-service";
import type { Role, CounterpartyType } from "@/lib/db/types";

export interface PartyRegistrationInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  type: CounterpartyType;
  notes?: string | null;
  partyKind?: PartyKind;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  alias?: string | null;
  serialNumber?: string | null;
  contact2?: string | null;
  reference?: string | null;
  state?: string | null;
  district?: string | null;
  taluka?: string | null;
  village?: string | null;
  pinCode?: string | null;
  pan?: string | null;
  aadhaar?: string | null;
  gstin?: string | null;
  occupation?: string | null;
  dateOfBirth?: string | null;
  anniversaryDate?: string | null;
  referenceBy?: string | null;
  communication?: string | null;
  creditLimit?: string | number | null;
  openingBalanceDate?: string | null;
  openingDebit?: string | number | null;
  openingCredit?: string | number | null;
  bankName?: string | null;
  ifsc?: string | null;
  accountNumber?: string | null;
  branch?: string | null;
  isVip?: boolean;
  event?: string | null;
  udhariType?: string | null;
  averageRate?: string | number | null;
}

export type CreateCounterpartyInput = PartyRegistrationInput;
export type UpdateCounterpartyInput = Partial<PartyRegistrationInput>;

function blank(value: string | number | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function money(value: string | number | null | undefined, places: number): string | null {
  const text = blank(value);
  if (!text) return null;
  return new Decimal(text).toFixed(places);
}

function upper(value: string | null | undefined): string | null {
  const text = blank(value);
  return text ? text.toUpperCase() : null;
}

function applyRegistration(party: Counterparty, input: UpdateCounterpartyInput) {
  if (input.name !== undefined) party.name = input.name.trim();
  if (input.phone !== undefined) party.phone = blank(input.phone);
  if (input.email !== undefined) party.email = blank(input.email);
  if (input.address !== undefined) party.address = blank(input.address);
  if (input.type !== undefined) party.type = input.type;
  if (input.notes !== undefined) party.notes = blank(input.notes);
  if (input.partyKind !== undefined) party.partyKind = input.partyKind;
  if (input.firstName !== undefined) party.firstName = blank(input.firstName);
  if (input.middleName !== undefined) party.middleName = blank(input.middleName);
  if (input.lastName !== undefined) party.lastName = blank(input.lastName);
  if (input.fullName !== undefined) party.fullName = blank(input.fullName);
  if (input.alias !== undefined) party.alias = blank(input.alias);
  if (input.serialNumber !== undefined) party.serialNumber = blank(input.serialNumber);
  if (input.contact2 !== undefined) party.contact2 = blank(input.contact2);
  if (input.reference !== undefined) party.reference = blank(input.reference);
  if (input.state !== undefined) party.state = blank(input.state);
  if (input.district !== undefined) party.district = blank(input.district);
  if (input.taluka !== undefined) party.taluka = blank(input.taluka);
  if (input.village !== undefined) party.village = blank(input.village);
  if (input.pinCode !== undefined) party.pinCode = blank(input.pinCode);
  if (input.pan !== undefined) party.pan = upper(input.pan);
  if (input.aadhaar !== undefined) party.aadhaar = blank(input.aadhaar);
  if (input.gstin !== undefined) party.gstin = upper(input.gstin);
  if (input.occupation !== undefined) party.occupation = blank(input.occupation);
  if (input.dateOfBirth !== undefined) party.dateOfBirth = blank(input.dateOfBirth);
  if (input.anniversaryDate !== undefined) party.anniversaryDate = blank(input.anniversaryDate);
  if (input.referenceBy !== undefined) party.referenceBy = blank(input.referenceBy);
  if (input.communication !== undefined) party.communication = blank(input.communication);
  if (input.creditLimit !== undefined) party.creditLimit = money(input.creditLimit, 2);
  if (input.openingBalanceDate !== undefined) party.openingBalanceDate = blank(input.openingBalanceDate);
  if (input.openingDebit !== undefined) party.openingDebit = money(input.openingDebit, 2);
  if (input.openingCredit !== undefined) party.openingCredit = money(input.openingCredit, 2);
  if (input.bankName !== undefined) party.bankName = blank(input.bankName);
  if (input.ifsc !== undefined) party.ifsc = upper(input.ifsc);
  if (input.accountNumber !== undefined) party.accountNumber = blank(input.accountNumber);
  if (input.branch !== undefined) party.branch = blank(input.branch);
  if (input.isVip !== undefined) party.isVip = input.isVip;
  if (input.event !== undefined) party.event = blank(input.event);
  if (input.udhariType !== undefined) party.udhariType = blank(input.udhariType);
  if (input.averageRate !== undefined) party.averageRate = money(input.averageRate, 4);
}

async function assertSerialAvailable(
  serial: string | null,
  transaction: Transaction,
  ignoreId?: string
) {
  if (!serial) return;
  const existing = await Counterparty.findOne({
    where: { serialNumber: serial },
    transaction,
  });
  if (existing && existing.id !== ignoreId) {
    throw new Error(`Serial number ${serial} is already used by ${existing.name}.`);
  }
}

async function nextSerialNumber(transaction: Transaction): Promise<string> {
  const latest = await Counterparty.findOne({
    where: { serialNumber: { [Op.like]: "P-%" } },
    order: [["serialNumber", "DESC"]],
    transaction,
  });
  const current = latest?.serialNumber?.match(/^P-(\d+)$/);
  let next = current ? Number(current[1]) + 1 : 1;
  for (;;) {
    const serial = `P-${String(next).padStart(5, "0")}`;
    const taken = await Counterparty.findOne({
      where: { serialNumber: serial },
      transaction,
    });
    if (!taken) return serial;
    next += 1;
  }
}

export async function getCounterparty(id: string) {
  const cp = await Counterparty.findByPk(id);
  if (!cp) throw new Error(`Counterparty ${id} not found.`);

  const [purchases, sales] = await Promise.all([
    Purchase.count({ where: { counterpartyId: id } }),
    Sale.count({ where: { counterpartyId: id } }),
  ]);

  return {
    ...cp.get({ plain: true }),
    _count: {
      purchases,
      sales,
    },
  };
}

export async function listCounterparties(filters?: {
  type?: CounterpartyType;
  isActive?: boolean;
  search?: string;
}) {
  const where: any = {};

  if (filters?.type) {
    where.type = filters.type;
  }

  if (filters?.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  if (filters?.search) {
    const s = `%${filters.search.trim()}%`;
    where[Op.or] = [
      { name: { [Op.like]: s } },
      { fullName: { [Op.like]: s } },
      { alias: { [Op.like]: s } },
      { serialNumber: { [Op.like]: s } },
      { phone: { [Op.like]: s } },
      { contact2: { [Op.like]: s } },
      { email: { [Op.like]: s } },
    ];
  }

  const counterparties = await Counterparty.findAll({
    where,
    order: [["name", "ASC"]],
  });

  return Promise.all(
    counterparties.map(async (cp) => {
      const [purchases, sales] = await Promise.all([
        Purchase.count({ where: { counterpartyId: cp.id } }),
        Sale.count({ where: { counterpartyId: cp.id } }),
      ]);
      return {
        ...cp.get({ plain: true }),
        _count: {
          purchases,
          sales,
        },
      };
    })
  );
}

export async function createCounterparty(
  actorId: string,
  actorRole: Role,
  input: CreateCounterpartyInput
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("create counterparty");
  }

  const name = input.name.trim();
  if (!name) throw new Error("Counterparty name is required.");

  return runTransaction(async (t) => {
    const serial = blank(input.serialNumber) ?? (await nextSerialNumber(t));
    await assertSerialAvailable(serial, t);

    const counterparty = Counterparty.build({
      name,
      type: input.type,
      partyKind: input.partyKind ?? "INDIVIDUAL",
      isVip: input.isVip ?? false,
    });
    applyRegistration(counterparty, { ...input, name, serialNumber: serial });
    await counterparty.save({ transaction: t });

    await writeAudit(t, {
      action: "CREATE",
      entityType: "Counterparty",
      entityId: counterparty.id,
      actorId,
      nextState: {
        name: counterparty.name,
        type: counterparty.type,
        partyKind: counterparty.partyKind,
        serialNumber: counterparty.serialNumber,
      },
      description: `Created counterparty ${counterparty.name} (${counterparty.type})`,
    });

    return counterparty.get({ plain: true });
  });
}

export async function updateCounterparty(
  actorId: string,
  actorRole: Role,
  id: string,
  input: UpdateCounterpartyInput
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("update counterparty");
  }

  return runTransaction(async (t) => {
    const prev = await Counterparty.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!prev) throw new Error(`Counterparty ${id} not found.`);

    if (input.serialNumber !== undefined) {
      await assertSerialAvailable(blank(input.serialNumber), t, id);
    }

    const prevName = prev.name;
    const prevType = prev.type;
    applyRegistration(prev, input);
    if (!prev.name.trim()) throw new Error("Counterparty name is required.");
    await prev.save({ transaction: t });

    await writeAudit(t, {
      action: "UPDATE",
      entityType: "Counterparty",
      entityId: id,
      actorId,
      prevState: { name: prevName, type: prevType },
      nextState: { name: prev.name, type: prev.type, serialNumber: prev.serialNumber },
      description: `Updated counterparty ${prevName}`,
    });

    return prev.get({ plain: true });
  });
}

export async function setCounterpartyActive(
  actorId: string,
  actorRole: Role,
  id: string,
  isActive: boolean
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("activate/deactivate counterparty");
  }

  return runTransaction(async (t) => {
    const prev = await Counterparty.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!prev) throw new Error(`Counterparty ${id} not found.`);

    const prevActive = prev.isActive;
    prev.isActive = isActive;
    await prev.save({ transaction: t });

    await writeAudit(t, {
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entityType: "Counterparty",
      entityId: id,
      actorId,
      prevState: { isActive: prevActive },
      nextState: { isActive },
      description: `Counterparty ${prev.name} ${isActive ? "activated" : "deactivated"}`,
    });

    return prev.get({ plain: true });
  });
}
