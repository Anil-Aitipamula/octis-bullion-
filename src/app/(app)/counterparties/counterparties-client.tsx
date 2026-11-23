"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  Plus,
  CheckCircle,
  XCircle,
  Loader2,
  Search,
  Wallet,
  Camera,
  Fingerprint,
  ShieldCheck,
  BookOpen,
} from "lucide-react";
import {
  createCounterpartyAction,
  updateCounterpartyAction,
  toggleCounterpartyActiveAction,
} from "@/lib/actions/counterparty-actions";
import { getPartyOutstandingAction } from "@/lib/actions/payment-actions";
import { formatCurrency, formatDate } from "@/lib/utils/helpers";
import type { CounterpartyType } from "@/lib/db/types";

type PartyKind = "INDIVIDUAL" | "ORGANISATION";

interface CounterpartyItem {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  type: CounterpartyType;
  isActive: boolean;
  notes?: string | null;
  partyKind?: PartyKind | null;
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
  isVip?: boolean | null;
  event?: string | null;
  udhariType?: string | null;
  averageRate?: string | number | null;
  _count?: { purchases: number; sales: number };
}

interface PartyForm {
  partyKind: PartyKind;
  name: string;
  firstName: string;
  middleName: string;
  lastName: string;
  fullName: string;
  alias: string;
  serialNumber: string;
  type: CounterpartyType;
  phone: string;
  contact2: string;
  reference: string;
  address: string;
  state: string;
  district: string;
  taluka: string;
  village: string;
  pinCode: string;
  email: string;
  pan: string;
  aadhaar: string;
  gstin: string;
  occupation: string;
  dateOfBirth: string;
  anniversaryDate: string;
  referenceBy: string;
  communication: string;
  creditLimit: string;
  openingBalanceDate: string;
  openingDebit: string;
  openingCredit: string;
  bankName: string;
  ifsc: string;
  accountNumber: string;
  branch: string;
  isVip: boolean;
  event: string;
  udhariType: string;
  averageRate: string;
  notes: string;
}

interface LedgerView {
  supplierPayableOutstanding: string;
  customerReceivableOutstanding: string;
  netOutstanding: string;
  totalPurchasesAmount: string;
  totalSalesAmount: string;
  totalPaymentsMade: string;
  totalPaymentsReceived: string;
  recentTransactions: Array<{
    id: string;
    date: string;
    type: string;
    reference: string;
    amount: string;
    status: string;
  }>;
}

const inputClass =
  "w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[#C59A58]";

function emptyForm(): PartyForm {
  return {
    partyKind: "INDIVIDUAL",
    name: "",
    firstName: "",
    middleName: "",
    lastName: "",
    fullName: "",
    alias: "",
    serialNumber: "",
    type: "CUSTOMER",
    phone: "",
    contact2: "",
    reference: "",
    address: "",
    state: "",
    district: "",
    taluka: "",
    village: "",
    pinCode: "",
    email: "",
    pan: "",
    aadhaar: "",
    gstin: "",
    occupation: "",
    dateOfBirth: "",
    anniversaryDate: "",
    referenceBy: "",
    communication: "",
    creditLimit: "",
    openingBalanceDate: "",
    openingDebit: "",
    openingCredit: "",
    bankName: "",
    ifsc: "",
    accountNumber: "",
    branch: "",
    isVip: false,
    event: "",
    udhariType: "",
    averageRate: "",
    notes: "",
  };
}

function dateInput(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return "";
}

function amountInput(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
}

function formFromParty(party: CounterpartyItem): PartyForm {
  return {
    partyKind: party.partyKind || "INDIVIDUAL",
    name: party.name || "",
    firstName: party.firstName || "",
    middleName: party.middleName || "",
    lastName: party.lastName || "",
    fullName: party.fullName || "",
    alias: party.alias || "",
    serialNumber: party.serialNumber || "",
    type: party.type,
    phone: party.phone || "",
    contact2: party.contact2 || "",
    reference: party.reference || "",
    address: party.address || "",
    state: party.state || "",
    district: party.district || "",
    taluka: party.taluka || "",
    village: party.village || "",
    pinCode: party.pinCode || "",
    email: party.email || "",
    pan: party.pan || "",
    aadhaar: party.aadhaar || "",
    gstin: party.gstin || "",
    occupation: party.occupation || "",
    dateOfBirth: dateInput(party.dateOfBirth),
    anniversaryDate: dateInput(party.anniversaryDate),
    referenceBy: party.referenceBy || "",
    communication: party.communication || "",
    creditLimit: amountInput(party.creditLimit),
    openingBalanceDate: dateInput(party.openingBalanceDate),
    openingDebit: amountInput(party.openingDebit),
    openingCredit: amountInput(party.openingCredit),
    bankName: party.bankName || "",
    ifsc: party.ifsc || "",
    accountNumber: party.accountNumber || "",
    branch: party.branch || "",
    isVip: Boolean(party.isVip),
    event: party.event || "",
    udhariType: party.udhariType || "",
    averageRate: amountInput(party.averageRate),
    notes: party.notes || "",
  };
}

function payloadFromForm(form: PartyForm) {
  const composed = [form.firstName, form.middleName, form.lastName].filter(Boolean).join(" ").trim();
  const name = form.name.trim() || form.fullName.trim() || composed;
  return {
    ...form,
    name,
    fullName: form.fullName.trim() || composed || name,
  };
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={className}>
      <span className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">{label}</span>
      {children}
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
      <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[#C59A58]">{title}</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  );
}

export function CounterpartiesClient({
  initialCounterparties,
  userRole,
}: {
  initialCounterparties: CounterpartyItem[];
  userRole: "ADMIN" | "STAFF";
}) {
  const router = useRouter();
  const [parties, setParties] = useState(initialCounterparties);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<PartyForm>(emptyForm());
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerView | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const isAdmin = userRole === "ADMIN";
  const selected = parties.find((party) => party.id === selectedId) || null;

  useEffect(() => {
    setParties(initialCounterparties);
  }, [initialCounterparties]);

  const filtered = parties.filter((party) => {
    const haystack = [party.name, party.fullName, party.alias, party.serialNumber, party.phone, party.email]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  });

  const set = <K extends keyof PartyForm>(key: K, value: PartyForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const selectParty = (party: CounterpartyItem) => {
    setSelectedId(party.id);
    setForm(formFromParty(party));
    setLedger(null);
    setNotice(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const startNew = () => {
    setSelectedId(null);
    setForm(emptyForm());
    setLedger(null);
    setNotice(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const save = (mode: "create" | "update") => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const body = payloadFromForm(form);
    if (!body.name) {
      setErrorMsg("Name is required.");
      return;
    }
    startTransition(async () => {
      const res =
        mode === "create"
          ? await createCounterpartyAction(body)
          : await updateCounterpartyAction(selectedId || "", body);
      if (!res.success || !res.data) {
        setErrorMsg(res.error || "Could not save the party");
        return;
      }
      const saved = res.data as CounterpartyItem;
      setParties((current) => {
        const without = current.filter((party) => party.id !== saved.id);
        const previous = current.find((party) => party.id === saved.id);
        return [...without, { ...previous, ...saved }].sort((a, b) => a.name.localeCompare(b.name));
      });
      setSelectedId(saved.id);
      setForm(formFromParty({ ...saved, type: saved.type }));
      setSuccessMsg(mode === "create" ? "Party saved." : "Party updated.");
      router.refresh();
    });
  };

  const deleteParty = () => {
    if (!selected) return;
    if (!selected.isActive) {
      setNotice("This party is already inactive. Existing purchases and sales stay linked to the record.");
      return;
    }
    const confirmed = window.confirm(
      `Deactivate ${selected.name}? The party will leave active lists. Linked purchases and sales are kept.`
    );
    if (!confirmed) return;
    startTransition(async () => {
      const res = await toggleCounterpartyActiveAction(selected.id, false);
      if (!res.success) {
        setErrorMsg(res.error || "Could not delete the party");
        return;
      }
      setParties((current) =>
        current.map((party) => (party.id === selected.id ? { ...party, isActive: false } : party))
      );
      setSuccessMsg("Party deactivated.");
      router.refresh();
    });
  };

  const verifyContact = () => {
    const digits = form.phone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setNotice("Contact 1 needs a 10-digit number before it can be checked. Live phone verification is not connected.");
      return;
    }
    setNotice(`Contact 1 (${digits}) has a valid 10-digit format. OTP or telecom verification is not connected.`);
  };

  const showLedger = async () => {
    if (!selected) {
      setNotice("Select a saved party before opening the ledger.");
      return;
    }
    setLedgerLoading(true);
    setNotice(null);
    const res = await getPartyOutstandingAction(selected.id);
    setLedgerLoading(false);
    if (!res.success || !res.data) {
      setErrorMsg(res.error || "Could not load the party ledger");
      return;
    }
    setLedger(res.data as unknown as LedgerView);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-3 lg:sticky lg:top-0 lg:max-h-[calc(100vh-7rem)] lg:overflow-hidden lg:flex lg:flex-col">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, serial, phone"
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="space-y-1 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">No parties match this search.</p>
          ) : (
            filtered.map((party) => (
              <button
                key={party.id}
                type="button"
                onClick={() => selectParty(party)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  selectedId === party.id
                    ? "border-[#C59A58] bg-[#C59A58]/10"
                    : "border-transparent hover:bg-black/5 dark:hover:bg-white/5"
                } ${party.isActive ? "" : "opacity-60"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{party.name}</span>
                  {party.isVip ? (
                    <span className="shrink-0 text-[9px] font-bold uppercase text-[#C59A58]">VIP</span>
                  ) : null}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                  {party.serialNumber || "No serial"} · {party.partyKind || "INDIVIDUAL"} · {party.type}
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      <div className="space-y-4">
        {errorMsg ? (
          <div className="flex items-center justify-between rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="text-xs font-bold uppercase">
              Dismiss
            </button>
          </div>
        ) : null}
        {successMsg ? (
          <div className="rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-green-700 dark:text-green-400">
            {successMsg}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-[#C59A58]" />
              {selected ? selected.name : "New party"}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {selected
                ? `${selected.isActive ? "Active" : "Inactive"} · ${selected._count?.purchases ?? 0} purchases · ${selected._count?.sales ?? 0} sales`
                : "Fill the registration sections, then save."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={startNew} className="rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
              <Plus className="mr-1 inline h-3.5 w-3.5" />
              New Party
            </button>
            <button
              type="button"
              disabled={!isAdmin || isPending || Boolean(selectedId)}
              onClick={() => save("create")}
              className="rounded-xl bg-[#C59A58] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              {isPending ? <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" /> : null}
              Save Party
            </button>
            <button
              type="button"
              disabled={!isAdmin || isPending || !selectedId}
              onClick={() => save("update")}
              className="rounded-xl border border-[#C59A58] px-3 py-2 text-xs font-semibold text-[#C59A58] disabled:opacity-40"
            >
              Update
            </button>
            <button
              type="button"
              disabled={!isAdmin || isPending || !selectedId}
              onClick={deleteParty}
              className="rounded-xl border border-red-500/40 px-3 py-2 text-xs font-semibold text-red-500 disabled:opacity-40"
            >
              Delete Party
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <Section title="Party identity">
            <Field label="Party type">
              <select className={inputClass} value={form.partyKind} onChange={(event) => set("partyKind", event.target.value as PartyKind)}>
                <option value="INDIVIDUAL">Individual</option>
                <option value="ORGANISATION">Organisation</option>
              </select>
            </Field>
            <Field label="Trade role">
              <select className={inputClass} value={form.type} onChange={(event) => set("type", event.target.value as CounterpartyType)}>
                <option value="CUSTOMER">Customer</option>
                <option value="SUPPLIER">Supplier</option>
                <option value="BOTH">Both</option>
              </select>
            </Field>
            <Field label="Name *">
              <input className={inputClass} value={form.name} onChange={(event) => set("name", event.target.value)} required />
            </Field>
            <Field label="First name">
              <input className={inputClass} value={form.firstName} onChange={(event) => set("firstName", event.target.value)} />
            </Field>
            <Field label="Middle name">
              <input className={inputClass} value={form.middleName} onChange={(event) => set("middleName", event.target.value)} />
            </Field>
            <Field label="Last name">
              <input className={inputClass} value={form.lastName} onChange={(event) => set("lastName", event.target.value)} />
            </Field>
            <Field label="Full name">
              <input className={inputClass} value={form.fullName} onChange={(event) => set("fullName", event.target.value)} />
            </Field>
            <Field label="Alias">
              <input className={inputClass} value={form.alias} onChange={(event) => set("alias", event.target.value)} />
            </Field>
            <Field label="Serial number">
              <input className={inputClass} value={form.serialNumber} onChange={(event) => set("serialNumber", event.target.value)} placeholder="Assigned on save if left blank" />
            </Field>
          </Section>

          <Section title="Contact details">
            <Field label="Contact 1">
              <input className={inputClass} inputMode="numeric" value={form.phone} onChange={(event) => set("phone", event.target.value)} placeholder="10-digit mobile" />
            </Field>
            <Field label="Contact 2">
              <input className={inputClass} inputMode="numeric" value={form.contact2} onChange={(event) => set("contact2", event.target.value)} placeholder="10-digit mobile" />
            </Field>
            <Field label="Reference">
              <input className={inputClass} value={form.reference} onChange={(event) => set("reference", event.target.value)} />
            </Field>
            <div className="flex items-end">
              <button type="button" onClick={verifyContact} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify Contact
              </button>
            </div>
          </Section>

          <Section title="Address details">
            <Field label="Address" className="sm:col-span-2 xl:col-span-3">
              <textarea className={`${inputClass} min-h-20 resize-y`} value={form.address} onChange={(event) => set("address", event.target.value)} />
            </Field>
            <Field label="State">
              <input className={inputClass} value={form.state} onChange={(event) => set("state", event.target.value)} />
            </Field>
            <Field label="District">
              <input className={inputClass} value={form.district} onChange={(event) => set("district", event.target.value)} />
            </Field>
            <Field label="Taluka">
              <input className={inputClass} value={form.taluka} onChange={(event) => set("taluka", event.target.value)} />
            </Field>
            <Field label="Village">
              <input className={inputClass} value={form.village} onChange={(event) => set("village", event.target.value)} />
            </Field>
            <Field label="PIN code">
              <input className={inputClass} inputMode="numeric" maxLength={6} value={form.pinCode} onChange={(event) => set("pinCode", event.target.value)} />
            </Field>
            <Field label="Email ID">
              <input className={inputClass} type="email" value={form.email} onChange={(event) => set("email", event.target.value)} />
            </Field>
          </Section>

          <Section title="Personal and business details">
            <Field label="PAN">
              <input className={inputClass} value={form.pan} maxLength={10} onChange={(event) => set("pan", event.target.value.toUpperCase())} placeholder="ABCDE1234F" />
            </Field>
            <Field label="Aadhaar">
              <input className={inputClass} inputMode="numeric" maxLength={12} value={form.aadhaar} onChange={(event) => set("aadhaar", event.target.value)} />
            </Field>
            <Field label="GSTIN">
              <input className={inputClass} maxLength={15} value={form.gstin} onChange={(event) => set("gstin", event.target.value.toUpperCase())} />
            </Field>
            <Field label="Occupation">
              <input className={inputClass} value={form.occupation} onChange={(event) => set("occupation", event.target.value)} />
            </Field>
            <Field label="Date of birth">
              <input className={inputClass} type="date" value={form.dateOfBirth} onChange={(event) => set("dateOfBirth", event.target.value)} />
            </Field>
            <Field label="Anniversary date">
              <input className={inputClass} type="date" value={form.anniversaryDate} onChange={(event) => set("anniversaryDate", event.target.value)} />
            </Field>
            <Field label="Reference by">
              <input className={inputClass} value={form.referenceBy} onChange={(event) => set("referenceBy", event.target.value)} />
            </Field>
            <Field label="Communication" className="sm:col-span-2">
              <textarea className={`${inputClass} min-h-20 resize-y`} value={form.communication} onChange={(event) => set("communication", event.target.value)} />
            </Field>
          </Section>

          <Section title="Financial and banking details">
            <Field label="Credit limit">
              <input className={inputClass} type="number" min="0" step="0.01" value={form.creditLimit} onChange={(event) => set("creditLimit", event.target.value)} />
            </Field>
            <Field label="Opening balance date">
              <input className={inputClass} type="date" value={form.openingBalanceDate} onChange={(event) => set("openingBalanceDate", event.target.value)} />
            </Field>
            <Field label="Opening debit">
              <input className={inputClass} type="number" min="0" step="0.01" value={form.openingDebit} onChange={(event) => set("openingDebit", event.target.value)} />
            </Field>
            <Field label="Opening credit">
              <input className={inputClass} type="number" min="0" step="0.01" value={form.openingCredit} onChange={(event) => set("openingCredit", event.target.value)} />
            </Field>
            <Field label="Bank">
              <input className={inputClass} value={form.bankName} onChange={(event) => set("bankName", event.target.value)} />
            </Field>
            <Field label="IFSC">
              <input className={inputClass} maxLength={11} value={form.ifsc} onChange={(event) => set("ifsc", event.target.value.toUpperCase())} placeholder="HDFC0001234" />
            </Field>
            <Field label="Account number">
              <input className={inputClass} inputMode="numeric" value={form.accountNumber} onChange={(event) => set("accountNumber", event.target.value)} />
            </Field>
            <Field label="Branch">
              <input className={inputClass} value={form.branch} onChange={(event) => set("branch", event.target.value)} />
            </Field>
          </Section>

          <Section title="Additional information">
            <label className="flex items-center gap-2 rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]">
              <input type="checkbox" checked={form.isVip} onChange={(event) => set("isVip", event.target.checked)} />
              VIP customer
            </label>
            <Field label="Event">
              <input className={inputClass} value={form.event} onChange={(event) => set("event", event.target.value)} />
            </Field>
            <Field label="Udhari type">
              <input className={inputClass} value={form.udhariType} onChange={(event) => set("udhariType", event.target.value)} />
            </Field>
            <Field label="Average rate">
              <input className={inputClass} type="number" min="0" step="0.0001" value={form.averageRate} onChange={(event) => set("averageRate", event.target.value)} />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <textarea className={`${inputClass} min-h-20 resize-y`} value={form.notes} onChange={(event) => set("notes", event.target.value)} />
            </Field>
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-3">
              <button type="button" onClick={showLedger} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
                {ledgerLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
                Show Ledger
              </button>
              <button type="button" onClick={() => setNotice("Capture Photo needs a camera. No camera integration is connected, so a photo was not stored.")} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
                <Camera className="h-3.5 w-3.5" />
                Capture Photo
              </button>
              <button type="button" onClick={() => setNotice("Capture Thumb needs a biometric scanner. No scanner is connected, so a thumb impression was not stored.")} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
                <Fingerprint className="h-3.5 w-3.5" />
                Capture Thumb
              </button>
            </div>
          </Section>
        </div>

        {notice ? (
          <div className="rounded-xl border border-[#C59A58]/30 bg-[#C59A58]/10 px-4 py-3 text-xs text-[var(--text-primary)]">
            {notice}
          </div>
        ) : null}

        {ledger ? (
          <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-card)] p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Wallet className="h-4 w-4 text-[#C59A58]" />
              Party ledger
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <LedgerStat label="Supplier payable" value={formatCurrency(ledger.supplierPayableOutstanding)} />
              <LedgerStat label="Customer receivable" value={formatCurrency(ledger.customerReceivableOutstanding)} />
              <LedgerStat label="Net outstanding" value={formatCurrency(ledger.netOutstanding)} />
            </div>
            <p className="mt-3 text-[11px] text-[var(--text-muted)]">
              Posted purchases {formatCurrency(ledger.totalPurchasesAmount)} · Posted sales {formatCurrency(ledger.totalSalesAmount)} · Paid {formatCurrency(ledger.totalPaymentsMade)} · Received {formatCurrency(ledger.totalPaymentsReceived)}.
              Opening debit and credit on this form are stored with the party and are not posted into this ledger.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.recentTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-[var(--text-muted)]">No posted purchases, sales, or payments for this party.</td>
                    </tr>
                  ) : (
                    ledger.recentTransactions.slice(0, 12).map((row) => (
                      <tr key={`${row.type}-${row.id}`} className="border-t border-[var(--border-primary)]">
                        <td className="py-2 pr-3">{formatDate(row.date)}</td>
                        <td className="py-2 pr-3">{row.type}</td>
                        <td className="py-2 pr-3">{row.reference}</td>
                        <td className="py-2 pr-3 text-right">{formatCurrency(row.amount)}</td>
                        <td className="py-2">{row.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {selected && !selected.isActive ? (
          <div className="flex items-center gap-2 text-xs text-red-500">
            <XCircle className="h-3.5 w-3.5" />
            This party is inactive and is hidden from purchase, sale, and payment lists.
          </div>
        ) : selected ? (
          <div className="flex items-center gap-2 text-xs text-green-600 dark:text-green-400">
            <CheckCircle className="h-3.5 w-3.5" />
            Active parties remain available in the existing party selectors.
          </div>
        ) : null}
      </div>
    </div>
  );
}

function LedgerStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--border-primary)] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 text-sm font-bold text-[var(--text-primary)]">{value}</div>
    </div>
  );
}
