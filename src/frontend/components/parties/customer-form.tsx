"use client";

import { useState } from "react";

export interface CustomerFormState {
  party_name: string;
  partyKind: "INDIVIDUAL";
  mobile: string;
  email: string;
  city: string;
  address: string;
  aadhaar: string;
  pan_number: string;
  dateOfBirth: string;
  anniversaryDate: string;
  notes: string;
  types: ["CUSTOMER"];
  openingDebit: string;
  openingCredit: string;
  openingBalanceDate: string;
}

export const emptyCustomerForm = (): CustomerFormState => ({
  party_name: "",
  partyKind: "INDIVIDUAL",
  mobile: "",
  email: "",
  city: "",
  address: "",
  aadhaar: "",
  pan_number: "",
  dateOfBirth: "",
  anniversaryDate: "",
  notes: "",
  types: ["CUSTOMER"],
  openingDebit: "",
  openingCredit: "",
  openingBalanceDate: "",
});

export function customerToForm(
  party: Record<string, unknown> | null | undefined
): CustomerFormState {
  if (!party) return emptyCustomerForm();
  return {
    ...emptyCustomerForm(),
    party_name: String(party.party_name || party.name || ""),
    mobile: String(party.mobile || party.phone || ""),
    email: String(party.email || ""),
    city: String(party.city || ""),
    address: String(party.address || ""),
    aadhaar: String(party.aadhaar || ""),
    pan_number: String(party.pan_number || party.pan || ""),
    dateOfBirth: String(party.dateOfBirth || "").slice(0, 10),
    anniversaryDate: String(party.anniversaryDate || "").slice(0, 10),
    notes: String(party.notes || ""),
    openingDebit: String(party.openingDebit || ""),
    openingCredit: String(party.openingCredit || ""),
    openingBalanceDate: String(party.openingBalanceDate || "").slice(0, 10),
  };
}

interface CustomerFormProps {
  initialData?: Partial<CustomerFormState>;
  submitting?: boolean;
  submitLabel?: string;
  onSubmit: (payload: CustomerFormState) => void;
  onCancel: () => void;
  formError?: string | null;
}

/** Same modal pattern as Add Vendor — no Individual/Organisation type. */
export function CustomerForm({
  initialData = {},
  submitting = false,
  submitLabel = "Create Customer",
  onSubmit,
  onCancel,
  formError = null,
}: CustomerFormProps) {
  const [form, setForm] = useState<CustomerFormState>(() => ({
    ...emptyCustomerForm(),
    ...initialData,
    partyKind: "INDIVIDUAL",
    types: ["CUSTOMER"],
  }));
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  const set = <K extends keyof CustomerFormState>(key: K, val: CustomerFormState[K]) => {
    setForm((p) => ({ ...p, [key]: val }));
    if (errors[key as string]) setErrors((p) => ({ ...p, [key]: false }));
  };

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const newErrors: Record<string, boolean> = {};
    if (!form.party_name.trim()) newErrors.party_name = true;
    if (form.mobile.trim() && !/^\d{10,15}$/.test(form.mobile.trim())) {
      newErrors.mobile = true;
      setLocalError("Mobile must be 10–15 digits");
    }
    if (form.aadhaar && form.aadhaar.length !== 12) {
      newErrors.aadhaar = true;
      setLocalError("Aadhaar must be exactly 12 digits");
    }
    if (form.pan_number && form.pan_number.length !== 10) {
      newErrors.pan_number = true;
      setLocalError("PAN must be exactly 10 characters");
    }
    if (Object.keys(newErrors).length) {
      setErrors(newErrors);
      if (newErrors.party_name) setLocalError("Name is required");
      return;
    }
    onSubmit({
      ...form,
      party_name: form.party_name.trim(),
      mobile: form.mobile.trim(),
      email: form.email.trim(),
      city: form.city.trim(),
      address: form.address.trim(),
      aadhaar: form.aadhaar.trim(),
      pan_number: form.pan_number.trim(),
      notes: form.notes.trim(),
      partyKind: "INDIVIDUAL",
      types: ["CUSTOMER"],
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
              Customer Name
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
                style={errors.mobile ? { borderColor: "#dc3545" } : undefined}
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
              style={errors.pan_number ? { borderColor: "#dc3545" } : undefined}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Aadhaar
            </label>
            <input
              className="input-gold w-full font-mono text-sm"
              value={form.aadhaar}
              onChange={(e) =>
                set("aadhaar", e.target.value.replace(/\D/g, "").slice(0, 12))
              }
              placeholder="12-digit number"
              style={errors.aadhaar ? { borderColor: "#dc3545" } : undefined}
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
          Personal
        </h4>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Date of Birth
            </label>
            <input
              className="input-gold w-full text-sm"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => set("dateOfBirth", e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[var(--text-primary)]">
              Anniversary
            </label>
            <input
              className="input-gold w-full text-sm"
              type="date"
              value={form.anniversaryDate}
              onChange={(e) => set("anniversaryDate", e.target.value)}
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
