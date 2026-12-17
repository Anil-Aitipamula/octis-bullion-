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
import { Counterparty } from "@/backend/db/models/Counterparty";
import type {
  CounterpartyAttributes,
  PartyKind,
} from "@/backend/db/models/Counterparty";
import { Purchase } from "@/backend/db/models/Purchase";
import { Sale } from "@/backend/db/models/Sale";
import { runTransaction } from "@/backend/db";
import { writeAudit } from "./audit-service";
import { ensurePartyCreditSchema } from "@/backend/db/ensure-party-credit";
import { UnauthorizedError } from "./stock-service";
import type { Role, CounterpartyType } from "@/backend/db/types";
import {
  isBusinessPartyTradeRole,
  legacyTypesFromTradeType,
  parseJsonArray,
} from "@/shared/party/party-types";

/** Resolve optional Booked For customer/party (pure tracking — no ledger or stock effect). */
export async function resolveBookedForTracking(
  transaction: Transaction,
  bookedForCounterpartyId?: string | null,
  bookedForName?: string | null,
): Promise<{ bookedForCounterpartyId: string | null; bookedForName: string | null }> {
  const id = bookedForCounterpartyId?.trim() || null;
  if (!id) {
    return {
      bookedForCounterpartyId: null,
      bookedForName: bookedForName?.trim() || null,
    };
  }
  const row = await Counterparty.findByPk(id, {
    attributes: ["id", "name"],
    transaction,
  });
  if (!row) {
    throw new Error("Selected Booked For customer/party was not found.");
  }
  return {
    bookedForCounterpartyId: row.id,
    bookedForName: bookedForName?.trim() || row.name,
  };
}
import type {
  CreateCustomerInput,
  CreatePartyInput,
  UpdateCustomerInput,
  UpdatePartyInput,
} from "@/backend/validations/counterparty";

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
  city?: string | null;
  whatsapp?: string | null;
  partyTypes?: string[] | null;
  vendorCode?: string | null;
  vendorType?: string | null;
  tags?: string[] | null;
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
  if (input.city !== undefined) party.city = blank(input.city);
  if (input.whatsapp !== undefined) party.whatsapp = blank(input.whatsapp);
  if (input.partyTypes !== undefined) party.partyTypes = input.partyTypes ?? [];
  if (input.vendorCode !== undefined) party.vendorCode = upper(input.vendorCode);
  if (input.vendorType !== undefined) party.vendorType = blank(input.vendorType);
  if (input.tags !== undefined) party.tags = input.tags ?? [];
}

function mapPartyFormToRegistration(
  input: CreatePartyInput | UpdatePartyInput,
  existing?: { type?: CounterpartyType; partyKind?: PartyKind } | null
): PartyRegistrationInput {
  const tradeType: CounterpartyType = "SUPPLIER";
  return {
    name: input.party_name?.trim() || "",
    phone: input.mobile,
    email: input.email,
    address: input.address,
    type: tradeType,
    notes: input.notes,
    pan: input.pan_number,
    gstin: input.gst_number,
    city: input.city,
    bankName: input.bank_name,
    accountNumber: input.bank_account,
    ifsc: input.bank_ifsc,
    branch: input.bank_branch,
    partyTypes: [tradeType],
    vendorCode: input.vendor_code,
    vendorType:
      "vendor_type" in input && input.vendor_type
        ? input.vendor_type
        : "VENDOR",
    whatsapp: input.whatsapp,
    tags: input.tags || [],
    partyKind: input.partyKind ?? existing?.partyKind ?? "INDIVIDUAL",
    fullName: input.party_name?.trim() || null,
    openingDebit: "openingDebit" in input ? input.openingDebit : undefined,
    openingCredit: "openingCredit" in input ? input.openingCredit : undefined,
    openingBalanceDate:
      "openingBalanceDate" in input ? input.openingBalanceDate : undefined,
  };
}

function mapCustomerFormToRegistration(
  input: CreateCustomerInput | UpdateCustomerInput,
  existing?: { partyKind?: PartyKind } | null
): PartyRegistrationInput {
  const tradeType: CounterpartyType = "CUSTOMER";
  return {
    name: input.party_name?.trim() || "",
    phone: input.mobile,
    email: input.email,
    address: input.address,
    type: tradeType,
    notes: input.notes,
    pan: input.pan_number,
    city: input.city,
    aadhaar: "aadhaar" in input ? input.aadhaar : undefined,
    dateOfBirth: "dateOfBirth" in input ? input.dateOfBirth : undefined,
    anniversaryDate: "anniversaryDate" in input ? input.anniversaryDate : undefined,
    partyTypes: [tradeType],
    vendorCode: null,
    vendorType: null,
    whatsapp: null,
    tags: [],
    partyKind: input.partyKind ?? existing?.partyKind ?? "INDIVIDUAL",
    fullName: input.party_name?.trim() || null,
    openingDebit: "openingDebit" in input ? input.openingDebit : undefined,
    openingCredit: "openingCredit" in input ? input.openingCredit : undefined,
    openingBalanceDate:
      "openingBalanceDate" in input ? input.openingBalanceDate : undefined,
  };
}

export type SerializedParty = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  type: CounterpartyType;
  partyKind?: PartyKind;
  isActive: boolean;
  notes?: string | null;
  serialNumber?: string | null;
  alias?: string | null;
  aadhaar?: string | null;
  dateOfBirth?: string | null;
  anniversaryDate?: string | null;
  pan?: string | null;
  gstin?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  ifsc?: string | null;
  branch?: string | null;
  city?: string | null;
  whatsapp?: string | null;
  partyTypes?: string[] | null;
  vendorCode?: string | null;
  vendorType?: string | null;
  tags?: string[] | null;
  party_name: string;
  party_code: string | null;
  mobile: string | null;
  pan_number: string | null;
  gst_number: string | null;
  bank_name: string | null;
  bank_account: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  types: string[];
  vendor_code: string | null;
  vendor_type: string | null;
  active: boolean;
  vendor_context: {
    vendor_code: string | null | undefined;
    tags: string[];
    whatsapp: string | null | undefined;
  } | null;
  _count?: { purchases: number; sales: number };
  [key: string]: unknown;
};

export function serializeParty(
  cp: Record<string, unknown> | CounterpartyAttributes
): SerializedParty {
  const row = cp as Record<string, unknown>;
  const tradeType = (row.type as CounterpartyType) || "BOTH";
  const partyTypes =
    parseJsonArray(row.partyTypes).length > 0
      ? parseJsonArray(row.partyTypes)
      : legacyTypesFromTradeType(tradeType);
  const tags = parseJsonArray(row.tags);
  const vendorCode = (row.vendorCode as string | null | undefined) ?? null;
  return {
    ...(row as object),
    id: String(row.id),
    name: String(row.name ?? ""),
    phone: (row.phone as string | null | undefined) ?? null,
    email: (row.email as string | null | undefined) ?? null,
    address: (row.address as string | null | undefined) ?? null,
    type: tradeType,
    isActive: row.isActive !== false,
    notes: (row.notes as string | null | undefined) ?? null,
    serialNumber: (row.serialNumber as string | null | undefined) ?? null,
    alias: (row.alias as string | null | undefined) ?? null,
    pan: (row.pan as string | null | undefined) ?? null,
    gstin: (row.gstin as string | null | undefined) ?? null,
    bankName: (row.bankName as string | null | undefined) ?? null,
    accountNumber: (row.accountNumber as string | null | undefined) ?? null,
    ifsc: (row.ifsc as string | null | undefined) ?? null,
    branch: (row.branch as string | null | undefined) ?? null,
    city: (row.city as string | null | undefined) ?? null,
    whatsapp: (row.whatsapp as string | null | undefined) ?? null,
    partyTypes,
    vendorCode,
    vendorType: (row.vendorType as string | null | undefined) ?? null,
    tags,
    party_name: String(row.name ?? ""),
    party_code:
      (row.serialNumber as string | null | undefined) ||
      vendorCode ||
      null,
    mobile: (row.phone as string | null | undefined) ?? null,
    pan_number: (row.pan as string | null | undefined) ?? null,
    gst_number: (row.gstin as string | null | undefined) ?? null,
    bank_name: (row.bankName as string | null | undefined) ?? null,
    bank_account: (row.accountNumber as string | null | undefined) ?? null,
    bank_ifsc: (row.ifsc as string | null | undefined) ?? null,
    bank_branch: (row.branch as string | null | undefined) ?? null,
    types: partyTypes,
    vendor_code: vendorCode,
    vendor_type: (row.vendorType as string | null | undefined) ?? null,
    active: row.isActive !== false,
    partyKind: (row.partyKind as PartyKind | undefined) ?? "INDIVIDUAL",
    aadhaar: (row.aadhaar as string | null | undefined) ?? null,
    dateOfBirth: (row.dateOfBirth as string | null | undefined) ?? null,
    anniversaryDate: (row.anniversaryDate as string | null | undefined) ?? null,
    vendor_context:
      isBusinessPartyTradeRole(tradeType, partyTypes) || vendorCode
        ? {
            vendor_code: vendorCode,
            tags,
            whatsapp: (row.whatsapp as string | null | undefined) ?? null,
          }
        : null,
    _count: row._count as { purchases: number; sales: number } | undefined,
  };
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
  await ensurePartyCreditSchema();
  const cp = await Counterparty.findByPk(id);
  if (!cp) throw new Error(`Counterparty ${id} not found.`);

  const [purchases, sales] = await Promise.all([
    Purchase.count({ where: { counterpartyId: id } }),
    Sale.count({ where: { counterpartyId: id } }),
  ]);

  return serializeParty({
    ...cp.get({ plain: true }),
    _count: {
      purchases,
      sales,
    },
  });
}

export async function listCounterparties(filters?: {
  type?: CounterpartyType;
  partyType?: string;
  isActive?: boolean;
  search?: string;
}) {
  await ensurePartyCreditSchema();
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
      { vendorCode: { [Op.like]: s } },
    ];
  }

  const counterparties = await Counterparty.findAll({
    where,
    order: [["name", "ASC"]],
  });

  const rows = await Promise.all(
    counterparties.map(async (cp) => {
      const [purchases, sales] = await Promise.all([
        Purchase.count({ where: { counterpartyId: cp.id } }),
        Sale.count({ where: { counterpartyId: cp.id } }),
      ]);
      return serializeParty({
        ...cp.get({ plain: true }),
        _count: {
          purchases,
          sales,
        },
      });
    })
  );

  if (filters?.partyType) {
    return rows.filter((row) =>
      (row.types as string[]).includes(filters.partyType as string)
    );
  }

  return rows;
}

export async function createPartyFromForm(
  actorId: string,
  actorRole: Role,
  input: CreatePartyInput
) {
  return createCounterparty(actorId, actorRole, mapPartyFormToRegistration(input));
}

export async function updatePartyFromForm(
  actorId: string,
  actorRole: Role,
  id: string,
  input: UpdatePartyInput
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("update counterparty");
  }
  const existing = await Counterparty.findByPk(id);
  if (!existing) throw new Error(`Counterparty ${id} not found.`);
  if (existing.type === "CUSTOMER") {
    throw new Error("This record is a customer. Use Edit Customer instead.");
  }
  const mapped = mapPartyFormToRegistration(input, {
    type: existing.type,
    partyKind: existing.partyKind,
  });
  if (!mapped.name && input.party_name === undefined) {
    mapped.name = existing.name;
  }
  return updateCounterparty(actorId, actorRole, id, mapped);
}

export async function createCustomerFromForm(
  actorId: string,
  actorRole: Role,
  input: CreateCustomerInput
) {
  return createCounterparty(actorId, actorRole, mapCustomerFormToRegistration(input));
}

export async function updateCustomerFromForm(
  actorId: string,
  actorRole: Role,
  id: string,
  input: UpdateCustomerInput
) {
  if (actorRole !== "ADMIN") {
    throw new UnauthorizedError("update counterparty");
  }
  const existing = await Counterparty.findByPk(id);
  if (!existing) throw new Error(`Counterparty ${id} not found.`);
  if (existing.type !== "CUSTOMER") {
    throw new Error("This record is a party. Use Edit Party instead.");
  }
  const mapped = mapCustomerFormToRegistration(input, {
    partyKind: existing.partyKind,
  });
  if (!mapped.name && input.party_name === undefined) {
    mapped.name = existing.name;
  }
  return updateCounterparty(actorId, actorRole, id, mapped);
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
        partyTypes: counterparty.partyTypes,
      },
      description: `Created counterparty ${counterparty.name} (${counterparty.type})`,
    });

    return serializeParty(counterparty.get({ plain: true }));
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
      nextState: {
        name: prev.name,
        type: prev.type,
        serialNumber: prev.serialNumber,
        partyTypes: prev.partyTypes,
      },
      description: `Updated counterparty ${prevName}`,
    });

    return serializeParty(prev.get({ plain: true }));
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
