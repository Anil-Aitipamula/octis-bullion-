"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Search, UserPlus, X } from "lucide-react";
import {
  createCounterpartyAction,
  createCustomerAction,
} from "@/backend/actions/counterparty-actions";
import { filterPartyOptions, formatPartySecondaryLine } from "@/shared/utils/party-search";
import { PartyFormModal } from "./party-form-modal";
import type { CustomerFormState } from "./customer-form";
import type { PartyFormState } from "./party-profile-form";

export type PartyOption = {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
  alias?: string | null;
  city?: string | null;
};

type Props = {
  customers: PartyOption[];
  parties: PartyOption[];
  /** Selected counterparty id (customer or party). */
  value: string;
  onChange: (id: string, row?: PartyOption, side?: "customer" | "party" | "") => void;
  disabled?: boolean;
  required?: boolean;
  /** Kept for caller compatibility; + Add new opens an inline modal like Gold Shop POS. */
  returnTo?: string;
  customerLabel?: string;
  partyLabel?: string;
  fieldClassName?: string;
  labelClassName?: string;
  labelStyle?: CSSProperties;
};

type Source = "customer" | "party" | "";

function pluralLabel(label: string) {
  const lower = label.toLowerCase();
  if (lower.endsWith("y")) return `${lower.slice(0, -1)}ies`;
  return `${lower}s`;
}

function primaryLabel(row: PartyOption) {
  const alias = row.alias?.trim();
  return alias ? `${row.name} (${alias})` : row.name;
}

type SearchPickerProps = {
  side: "customer" | "party";
  label: string;
  placeholder: string;
  emptyText: string;
  options: PartyOption[];
  selectedRow: PartyOption | null;
  selectedId: string;
  lockedByOther: boolean;
  lockedMessage: string;
  disabled?: boolean;
  required?: boolean;
  hasSelection: boolean;
  fieldClassName: string;
  labelClassName: string;
  labelStyle?: CSSProperties;
  badgeForOption?: (row: PartyOption) => string | null;
  secondaryActions?: React.ReactNode;
  onSelect: (row: PartyOption) => void;
  onClear: () => void;
  onOpenAdd: () => void;
};

function PartySearchPicker({
  side,
  label,
  placeholder,
  emptyText,
  options,
  selectedRow,
  selectedId,
  lockedByOther,
  lockedMessage,
  disabled,
  required,
  hasSelection,
  fieldClassName,
  labelClassName,
  labelStyle,
  badgeForOption,
  secondaryActions,
  onSelect,
  onClear,
  onOpenAdd,
}: SearchPickerProps) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => filterPartyOptions(options, search, 12), [options, search]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function choose(row: PartyOption) {
    setSearch("");
    setOpen(false);
    setActiveIndex(-1);
    onSelect(row);
  }

  const isDisabled = Boolean(disabled || lockedByOther);
  const displayName = selectedRow ? primaryLabel(selectedRow) : "";
  const secondary = selectedRow ? formatPartySecondaryLine(selectedRow) : "";

  return (
    <div ref={wrapRef} className="relative min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className={labelClassName} style={labelStyle}>
          {label}
          {required ? " *" : ""}
        </label>
        <div className="flex shrink-0 items-center gap-2">
          {secondaryActions}
          <button
            type="button"
            disabled={isDisabled}
            onClick={onOpenAdd}
            className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[var(--gs-primary)] hover:underline ${
              isDisabled ? "pointer-events-none opacity-40" : ""
            }`}
          >
            <UserPlus className="h-3 w-3" />
            {secondaryActions ? "Add customer" : "Add new"}
          </button>
        </div>
      </div>

      {selectedId && selectedRow && !lockedByOther ? (
        <div
          className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
          style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-semibold text-[var(--brown)]">{displayName}</p>
              {badgeForOption?.(selectedRow) && (
                <span className="shrink-0 rounded-full border border-[#e8c990] bg-white px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#8b4513]">
                  {badgeForOption(selectedRow)}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-[var(--brown-light)]">
              {secondary || (side === "customer" ? "Saved customer" : "Saved party")}
            </p>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#c9a96e] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6b3a2a] transition-colors hover:bg-[#fdf8f0]"
              title="Clear selection"
            >
              <X className="h-3 w-3" />
              Remove
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)] opacity-60" />
          <input
            type="text"
            value={lockedByOther ? "" : search}
            disabled={isDisabled}
            required={Boolean(required && !hasSelection && !lockedByOther)}
            placeholder={lockedByOther ? lockedMessage : placeholder}
            title={lockedByOther ? lockedMessage : undefined}
            onFocus={() => {
              if (!isDisabled) setOpen(true);
            }}
            onChange={(e) => {
              setSearch(e.target.value);
              setOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setActiveIndex((prev) => (prev < filtered.length - 1 ? prev + 1 : prev));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => (prev > 0 ? prev - 1 : -1));
              } else if (e.key === "Enter" && open) {
                e.preventDefault();
                const target = filtered[activeIndex >= 0 ? activeIndex : 0];
                if (target) choose(target);
              } else if (e.key === "Escape") {
                setOpen(false);
                setActiveIndex(-1);
              }
            }}
            className={`${fieldClassName} pl-8 ${
              isDisabled
                ? "cursor-not-allowed bg-[var(--cream-dark)]/70 text-[var(--text-muted)] opacity-60"
                : ""
            }`}
          />

          {open && !isDisabled && (
            <div
              className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border bg-white shadow-xl"
              style={{ borderColor: "#e8c990" }}
            >
              {filtered.length === 0 ? (
                <div className="p-2.5 text-xs text-[var(--text-muted)]">
                  <p>{emptyText}</p>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setOpen(false);
                      onOpenAdd();
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 font-semibold text-[var(--gs-primary)] hover:underline"
                  >
                    <UserPlus className="h-3 w-3" />
                    Add new {side === "customer" ? "customer" : "party"}
                  </button>
                </div>
              ) : (
                filtered.map((row, idx) => {
                  const rowSecondary = formatPartySecondaryLine(row);
                  const active = activeIndex === idx;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(row)}
                      className={`w-full border-b px-3 py-2 text-left transition-colors last:border-b-0 ${
                        active ? "bg-[#fdf8f0]" : "hover:bg-[#fdf8f0]"
                      }`}
                      style={{ borderColor: "#f5e6c8" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[var(--brown)]">
                          {primaryLabel(row)}
                        </p>
                        {badgeForOption?.(row) && (
                          <span className="shrink-0 rounded-full border border-[#e8c990] bg-[#fdf8f0] px-1.5 py-px text-[9px] font-bold uppercase text-[#8b4513]">
                            {badgeForOption(row)}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[var(--brown-light)]">
                        {rowSecondary || badgeForOption?.(row) || (side === "customer" ? "Customer" : "Party")}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function mapCreatedOption(raw: Record<string, unknown>, fallbackName: string, fallbackPhone?: string | null): PartyOption {
  return {
    id: String(raw.id || ""),
    name: String(raw.name || raw.party_name || fallbackName),
    phone: (raw.phone ?? raw.mobile ?? fallbackPhone ?? null) as string | null,
    serialNumber: (raw.serialNumber ?? raw.party_code ?? null) as string | null,
    alias: (raw.alias ?? null) as string | null,
    city: (raw.city ?? null) as string | null,
  };
}

function usePartySelectLists({
  customers,
  parties,
  value,
  onChange,
}: {
  customers: PartyOption[];
  parties: PartyOption[];
  value: string;
  onChange: (id: string, row?: PartyOption, side?: "customer" | "party" | "") => void;
}) {
  const [pickedSide, setPickedSide] = useState<Source>("");
  const [addedCustomers, setAddedCustomers] = useState<PartyOption[]>([]);
  const [addedParties, setAddedParties] = useState<PartyOption[]>([]);
  const [addMode, setAddMode] = useState<"customer" | "party" | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, startTransition] = useTransition();

  const mergedCustomers = useMemo(() => {
    const seen = new Set(customers.map((c) => c.id));
    return [...addedCustomers.filter((c) => !seen.has(c.id)), ...customers];
  }, [customers, addedCustomers]);

  const mergedParties = useMemo(() => {
    const seen = new Set(parties.map((p) => p.id));
    return [...addedParties.filter((p) => !seen.has(p.id)), ...parties];
  }, [parties, addedParties]);

  const source: Source = useMemo(() => {
    if (!value) return "";
    if (pickedSide === "customer" && mergedCustomers.some((row) => row.id === value)) {
      return "customer";
    }
    if (pickedSide === "party" && mergedParties.some((row) => row.id === value)) {
      return "party";
    }
    if (mergedCustomers.some((row) => row.id === value)) return "customer";
    if (mergedParties.some((row) => row.id === value)) return "party";
    return "";
  }, [value, pickedSide, mergedCustomers, mergedParties]);

  function pick(side: "customer" | "party", row?: PartyOption) {
    if (!row) {
      setPickedSide("");
      onChange("", undefined, "");
      return;
    }
    setPickedSide(side);
    onChange(row.id, row, side);
  }

  function handleCustomerCreate(form: CustomerFormState) {
    setModalError(null);
    startTransition(async () => {
      const payload = {
        ...form,
        email: form.email || null,
        city: form.city || null,
        address: form.address || null,
        aadhaar: form.aadhaar || null,
        pan_number: form.pan_number || null,
        dateOfBirth: form.dateOfBirth || null,
        anniversaryDate: form.anniversaryDate || null,
        notes: form.notes || null,
        types: ["CUSTOMER"] as ["CUSTOMER"],
        openingDebit: form.openingDebit || null,
        openingCredit: form.openingCredit || null,
        openingBalanceDate: form.openingBalanceDate || null,
      };
      const res = await createCustomerAction(payload);
      if (!res.success || !res.data) {
        setModalError(res.error || "Failed to create customer");
        return;
      }
      const created = mapCreatedOption(res.data as Record<string, unknown>, form.party_name, form.mobile);
      setAddedCustomers((prev) => [created, ...prev]);
      setAddMode(null);
      pick("customer", created);
    });
  }

  function handlePartyCreate(form: PartyFormState) {
    setModalError(null);
    startTransition(async () => {
      const payload = {
        ...form,
        email: form.email || null,
        pan_number: form.pan_number || null,
        gst_number: form.gst_number || null,
        address: form.address || null,
        city: form.city || null,
        bank_name: form.bank_name || null,
        bank_account: form.bank_account || null,
        bank_ifsc: form.bank_ifsc || null,
        bank_branch: form.bank_branch || null,
        notes: form.notes || null,
        whatsapp: form.whatsapp || null,
        vendor_code: form.vendor_code || null,
        vendor_type: form.vendor_type || "VENDOR",
        tags: form.tags || [],
        types: ["SUPPLIER"] as ["SUPPLIER"],
        openingDebit: form.openingDebit || null,
        openingCredit: form.openingCredit || null,
        openingBalanceDate: form.openingBalanceDate || null,
      };
      const res = await createCounterpartyAction(payload);
      if (!res.success || !res.data) {
        setModalError(res.error || "Failed to create party");
        return;
      }
      const created = mapCreatedOption(res.data as Record<string, unknown>, form.party_name, form.mobile);
      setAddedParties((prev) => [created, ...prev]);
      setAddMode(null);
      pick("party", created);
    });
  }

  const addModal = addMode && typeof document !== "undefined"
    ? createPortal(
        <PartyFormModal
          isOpen={true}
          mode={addMode}
          zIndexClass="z-[80]"
          onClose={() => {
            setAddMode(null);
            setModalError(null);
          }}
          onSubmitCustomer={handleCustomerCreate}
          onSubmitParty={handlePartyCreate}
          submitting={submitting}
          formError={modalError}
        />,
        document.body,
      )
    : null;

  return {
    mergedCustomers,
    mergedParties,
    source,
    pick,
    setAddMode,
    setModalError,
    addModal,
  };
}

/**
 * Unified single-input searchable picker combining Customers & Parties (for Exchange and Book For).
 */
export function UnifiedPartySelect({
  customers,
  parties,
  value,
  onChange,
  disabled,
  required,
  label = "Customer / Party",
  placeholder = "Search customer or party by name, mobile, alias...",
  fieldClassName = "input-gold w-full text-sm",
  labelClassName = "mb-1 block text-xs font-bold uppercase",
  labelStyle,
}: Omit<Props, "customerLabel" | "partyLabel"> & {
  label?: string;
  placeholder?: string;
}) {
  const {
    mergedCustomers,
    mergedParties,
    pick,
    setAddMode,
    setModalError,
    addModal,
  } = usePartySelectLists({ customers, parties, value, onChange });

  const { combinedOptions, roleById, sideById } = useMemo(() => {
    const customerIds = new Set(mergedCustomers.map((c) => c.id));
    const partyIds = new Set(mergedParties.map((p) => p.id));
    const map = new Map<string, PartyOption>();
    for (const c of mergedCustomers) map.set(c.id, c);
    for (const p of mergedParties) if (!map.has(p.id)) map.set(p.id, p);

    const roleMap = new Map<string, string>();
    const sideMap = new Map<string, "customer" | "party">();
    for (const id of map.keys()) {
      const inCust = customerIds.has(id);
      const inParty = partyIds.has(id);
      roleMap.set(id, inCust && inParty ? "Both" : inCust ? "Customer" : "Party");
      sideMap.set(id, inCust ? "customer" : "party");
    }
    return {
      combinedOptions: Array.from(map.values()),
      roleById: roleMap,
      sideById: sideMap,
    };
  }, [mergedCustomers, mergedParties]);

  const selectedRow = useMemo(
    () => (value ? combinedOptions.find((row) => row.id === value) || null : null),
    [value, combinedOptions],
  );

  return (
    <>
      <PartySearchPicker
        side="customer"
        label={label}
        placeholder={placeholder}
        emptyText="No matching customer or party found"
        options={combinedOptions}
        selectedRow={selectedRow}
        selectedId={value}
        lockedByOther={false}
        lockedMessage=""
        disabled={disabled}
        required={required}
        hasSelection={Boolean(value)}
        fieldClassName={fieldClassName}
        labelClassName={labelClassName}
        labelStyle={labelStyle}
        badgeForOption={(row) => roleById.get(row.id) || null}
        secondaryActions={
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setModalError(null);
              setAddMode("party");
            }}
            className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[var(--brown)] hover:underline ${
              disabled ? "pointer-events-none opacity-40" : ""
            }`}
          >
            <UserPlus className="h-3 w-3" />
            Add party
          </button>
        }
        onSelect={(row) => pick(sideById.get(row.id) || "customer", row)}
        onClear={() => pick("customer", undefined)}
        onOpenAdd={() => {
          setModalError(null);
          setAddMode("customer");
        }}
      />
      {addModal}
    </>
  );
}

/**
 * Gold Shop POS–style searchable Customer + Party pickers side by side.
 * Searches by name, mobile, alias, serial number, or city; lets user "+ Add new" inline.
 */
export function PartyCustomerSelectRow({
  customers,
  parties,
  value,
  onChange,
  disabled,
  required,
  customerLabel = "Customer",
  partyLabel = "Party",
  fieldClassName = "input-gold w-full text-sm",
  labelClassName = "mb-1 block text-xs font-bold uppercase",
  labelStyle,
}: Props) {
  const {
    mergedCustomers,
    mergedParties,
    source,
    pick,
    setAddMode,
    setModalError,
    addModal,
  } = usePartySelectLists({ customers, parties, value, onChange });

  const customerSelected = source === "customer" && !!value;
  const partySelected = source === "party" && !!value;
  const selectedCustomer = customerSelected
    ? mergedCustomers.find((row) => row.id === value) || null
    : null;
  const selectedParty = partySelected
    ? mergedParties.find((row) => row.id === value) || null
    : null;

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PartySearchPicker
          side="customer"
          label={customerLabel}
          placeholder={`Search ${customerLabel.toLowerCase()} by name or mobile...`}
          emptyText={`No matching ${pluralLabel(customerLabel)} found`}
          options={mergedCustomers}
          selectedRow={selectedCustomer}
          selectedId={customerSelected ? value : ""}
          lockedByOther={partySelected}
          lockedMessage={`Clear ${partyLabel} to choose a ${customerLabel}`}
          disabled={disabled}
          required={required}
          hasSelection={Boolean(value)}
          fieldClassName={fieldClassName}
          labelClassName={labelClassName}
          labelStyle={labelStyle}
          onSelect={(row) => pick("customer", row)}
          onClear={() => pick("customer", undefined)}
          onOpenAdd={() => {
            setModalError(null);
            setAddMode("customer");
          }}
        />

        <PartySearchPicker
          side="party"
          label={partyLabel}
          placeholder={`Search ${partyLabel.toLowerCase()} by name or mobile...`}
          emptyText={`No matching ${pluralLabel(partyLabel)} found`}
          options={mergedParties}
          selectedRow={selectedParty}
          selectedId={partySelected ? value : ""}
          lockedByOther={customerSelected}
          lockedMessage={`Clear ${customerLabel} to choose a ${partyLabel}`}
          disabled={disabled}
          required={required}
          hasSelection={Boolean(value)}
          fieldClassName={fieldClassName}
          labelClassName={labelClassName}
          labelStyle={labelStyle}
          onSelect={(row) => pick("party", row)}
          onClear={() => pick("party", undefined)}
          onOpenAdd={() => {
            setModalError(null);
            setAddMode("party");
          }}
        />
      </div>
      {addModal}
    </>
  );
}
