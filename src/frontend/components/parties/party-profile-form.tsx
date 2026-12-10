"use client";

import { useEffect, useState } from "react";
import {
  PARTY_KIND_OPTIONS,
  VENDOR_ROLE_OPTIONS,
  VENDOR_TAG_OPTIONS,
  generateVendorCodeFromName,
  type PartyKindValue,
  type VendorRoleValue,
  type VendorTagValue,
} from "@/shared/party/party-types";

export interface PartyFormState {
  party_name: string;
  partyKind: PartyKindValue;
  mobile: string;
  whatsapp: string;
  email: string;
  gst_number: string;
  pan_number: string;
  address: string;
  city: string;
  bank_name: string;
  bank_account: string;
  bank_ifsc: string;
  bank_branch: string;
  notes: string;
  vendor_code: string;
  vendor_type: VendorRoleValue;
  tags: VendorTagValue[];
  types: ["SUPPLIER"];
  openingDebit: string;
  openingCredit: string;
  openingBalanceDate: string;
}

export const emptyPartyForm = (): PartyFormState => ({
  party_name: "",
  partyKind: "INDIVIDUAL",
  mobile: "",
  whatsapp: "",
  email: "",
  gst_number: "",
  pan_number: "",
  address: "",
  city: "",
  bank_name: "",
  bank_account: "",
  bank_ifsc: "",
  bank_branch: "",
  notes: "",
  vendor_code: "",
  vendor_type: "VENDOR",
  tags: [],
  types: ["SUPPLIER"],
  openingDebit: "",
  openingCredit: "",
  openingBalanceDate: "",
});

export function partyToForm(party: Record<string, unknown> | null | undefined): PartyFormState {
  if (!party) return emptyPartyForm();
  const kind =
    party.partyKind === "ORGANISATION" ? "ORGANISATION" : "INDIVIDUAL";
  const tags = (Array.isArray(party.tags)
    ? party.tags
    : Array.isArray((party.vendor_context as { tags?: string[] } | null)?.tags)
      ? (party.vendor_context as { tags: string[] }).tags
      : []) as VendorTagValue[];
  const roleRaw = String(party.vendor_type || party.vendorType || "VENDOR").toUpperCase();
  const vendor_type: VendorRoleValue =
    roleRaw === "OWNER" || roleRaw === "PARTNER" ? roleRaw : "VENDOR";
  return {
    ...emptyPartyForm(),
    party_name: String(party.party_name || party.name || ""),
    partyKind: kind,
    mobile: String(party.mobile || party.phone || ""),
    whatsapp: String(
      party.whatsapp ||
        (party.vendor_context as { whatsapp?: string } | null)?.whatsapp ||
        ""
    ),
    email: String(party.email || ""),
    gst_number: String(party.gst_number || party.gstin || ""),
    pan_number: String(party.pan_number || party.pan || ""),
    address: String(party.address || ""),
    city: String(party.city || ""),
    bank_name: String(party.bank_name || party.bankName || ""),
    bank_account: String(party.bank_account || party.accountNumber || ""),
    bank_ifsc: String(party.bank_ifsc || party.ifsc || ""),
    bank_branch: String(party.bank_branch || party.branch || ""),
    notes: String(party.notes || ""),
    vendor_code: String(party.vendor_code || party.vendorCode || ""),
    vendor_type,
    tags,
    openingDebit: String(party.openingDebit || ""),
    openingCredit: String(party.openingCredit || ""),
    openingBalanceDate: String(party.openingBalanceDate || "").slice(0, 10),
  };
}

interface PartyProfileFormProps {
  initialData?: Partial<PartyFormState>;
  isEdit?: boolean;
  submitting?: boolean;
  submitLabel?: string;
  onSubmit: (payload: PartyFormState) => void;
  onCancel: () => void;
  formError?: string | null;
}

export function PartyProfileForm({
  initialData = {},
  isEdit = false,
  submitting = false,
  submitLabel = "Create Party",
  onSubmit,
  onCancel,
  formError = null,
}: PartyProfileFormProps) {
  const [form, setForm] = useState<PartyFormState>(() => ({
    ...emptyPartyForm(),
    ...initialData,
    partyKind: initialData.partyKind || "INDIVIDUAL",
    types: ["SUPPLIER"],
  }));
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [vendorCodeTouched, setVendorCodeTouched] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const set = <K extends keyof PartyFormState>(key: K, val: PartyFormState[K]) => {
    setForm((p) => ({ ...p, [key]: val }));
    if (errors[key as string]) setErrors((p) => ({ ...p, [key]: false }));
  };

  useEffect(() => {
    if (isEdit || vendorCodeTouched) return;
    const suggested = generateVendorCodeFromName(form.party_name);
    if (suggested && suggested !== form.vendor_code) {
      setForm((prev) => ({ ...prev, vendor_code: suggested }));
    }
  }, [form.party_name, isEdit, vendorCodeTouched, form.vendor_code]);

  function toggleTag(tag: VendorTagValue) {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const newErrors: Record<string, boolean> = {};
    if (!form.party_name.trim()) newErrors.party_name = true;
    if (form.pan_number && form.pan_number.length !== 10) {
      newErrors.pan_number = true;
      setLocalError("PAN must be 10 characters");
    }
    if (Object.keys(newErrors).length) {
      setErrors(newErrors);
      if (newErrors.party_name) setLocalError("Party name is required");
      return;
    }
    onSubmit({
      ...form,
      partyKind: form.partyKind || "INDIVIDUAL",
      party_name: form.party_name.trim(),
      mobile: form.mobile.trim(),
      email: form.email.trim(),
      pan_number: form.pan_number.trim(),
      gst_number: form.gst_number.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      bank_name: form.bank_name.trim(),
      bank_account: form.bank_account.trim(),
      bank_ifsc: form.bank_ifsc.trim(),
      bank_branch: form.bank_branch.trim(),
      notes: form.notes.trim(),
      vendor_code: form.vendor_code.trim().toUpperCase(),
      vendor_type: form.vendor_type || "VENDOR",
      whatsapp: form.whatsapp.trim(),
      types: ["SUPPLIER"],
      openingDebit: form.openingDebit.trim(),
      openingCredit: form.openingCredit.trim(),
      openingBalanceDate: form.openingBalanceDate.trim(),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {(formError || localError) && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {formError || localError}
        </div>
      )}

      <section>
        <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
          Basic Details
        </h4>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Vendor Name
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.party_name}
              onChange={(e) => set("party_name", e.target.value)}
              placeholder="Full name or business name"
              style={errors.party_name ? { borderColor: "#dc3545" } : undefined}
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Party role
            </label>
            <select
              className="input-gold w-full text-sm"
              value={form.vendor_type}
              onChange={(e) => set("vendor_type", e.target.value as VendorRoleValue)}
            >
              {VENDOR_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              Owner / Partner appear on Capital In and Drawing vouchers.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
                Mobile
              </label>
              <input
                className="input-gold w-full text-sm"
                value={form.mobile}
                onChange={(e) =>
                  set("mobile", e.target.value.replace(/\D/g, "").slice(0, 15))
                }
                placeholder="10-digit mobile"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
                Email
              </label>
              <input
                className="input-gold w-full text-sm"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>
        </div>
      </section>

      <section>
        <h4
          className="mb-2 text-xs font-bold uppercase"
          style={{ color: errors.partyKind ? "#dc3545" : "#9a7209" }}
        >
          Vendor Type
        </h4>
        <div className="flex flex-wrap gap-2">
          {PARTY_KIND_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => set("partyKind", value)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
                form.partyKind === value
                  ? "border-[var(--gs-primary)] bg-[var(--gs-primary)] text-white"
                  : "border-[var(--gs-border)] hover:border-[var(--gs-primary)]/40"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
          Vendor Details
        </h4>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
                Code
              </label>
              <input
                className="input-gold w-full font-mono text-sm uppercase"
                value={form.vendor_code}
                onChange={(e) => {
                  setVendorCodeTouched(true);
                  set(
                    "vendor_code",
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10)
                  );
                }}
                placeholder="e.g. SUP"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
                WhatsApp
              </label>
              <input
                className="input-gold w-full text-sm"
                value={form.whatsapp}
                onChange={(e) =>
                  set("whatsapp", e.target.value.replace(/\D/g, "").slice(0, 15))
                }
                placeholder="Optional"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Tags
            </label>
            <div className="flex flex-wrap gap-2">
              {VENDOR_TAG_OPTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold capitalize ${
                    form.tags.includes(tag)
                      ? "border-[var(--gs-primary)] bg-[var(--gs-primary)] text-white"
                      : "border-[var(--gs-border)] hover:border-[var(--gs-primary)]/40"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
          Tax & Address
        </h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              PAN
            </label>
            <input
              className="input-gold w-full text-sm uppercase"
              value={form.pan_number}
              onChange={(e) => set("pan_number", e.target.value.toUpperCase().slice(0, 10))}
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              GST
            </label>
            <input
              className="input-gold w-full text-sm uppercase"
              value={form.gst_number}
              onChange={(e) => set("gst_number", e.target.value.toUpperCase().slice(0, 20))}
              placeholder="Optional"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Address
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Street address"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              City
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.city}
              onChange={(e) => set("city", e.target.value)}
              placeholder="City"
            />
          </div>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
          Bank Details
        </h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Bank Name
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.bank_name}
              onChange={(e) => set("bank_name", e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Account No.
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.bank_account}
              onChange={(e) => set("bank_account", e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              IFSC
            </label>
            <input
              className="input-gold w-full text-sm uppercase"
              value={form.bank_ifsc}
              onChange={(e) => set("bank_ifsc", e.target.value.toUpperCase())}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Branch
            </label>
            <input
              className="input-gold w-full text-sm"
              value={form.bank_branch}
              onChange={(e) => set("bank_branch", e.target.value)}
            />
          </div>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-xs font-bold uppercase" style={{ color: "#9a7209" }}>
          Opening balance (ledger)
        </h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Debit (they owe)
            </label>
            <input
              className="input-gold w-full text-sm font-mono"
              value={form.openingDebit}
              onChange={(e) => set("openingDebit", e.target.value)}
              placeholder="0.00"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Credit (we owe)
            </label>
            <input
              className="input-gold w-full text-sm font-mono"
              value={form.openingCredit}
              onChange={(e) => set("openingCredit", e.target.value)}
              placeholder="0.00"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              As of date
            </label>
            <input
              type="date"
              className="input-gold w-full text-sm"
              value={form.openingBalanceDate}
              onChange={(e) => set("openingBalanceDate", e.target.value)}
            />
          </div>
        </div>
      </section>

      <section>
        <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
          Notes
        </label>
        <textarea
          className="input-gold w-full text-sm"
          rows={2}
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Optional notes"
        />
      </section>

      <div className="flex gap-3 border-t border-[var(--gs-border)] pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-xl border py-2.5 text-sm font-bold transition-all hover:bg-[var(--cream)]"
          style={{ borderColor: "#c9a96e", color: "#6b3a2a" }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="btn-gold flex-1 rounded-xl py-2.5 text-sm font-bold shadow-md disabled:opacity-70"
        >
          {submitting ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
