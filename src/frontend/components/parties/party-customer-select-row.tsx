"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";

export type PartyOption = {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
  alias?: string | null;
};

type Props = {
  customers: PartyOption[];
  parties: PartyOption[];
  /** Selected counterparty id (customer or party). */
  value: string;
  onChange: (id: string, row?: PartyOption) => void;
  disabled?: boolean;
  required?: boolean;
  /** Where to return after adding — used only as a hint query on counterparties. */
  returnTo?: string;
  customerLabel?: string;
  partyLabel?: string;
  fieldClassName?: string;
  labelClassName?: string;
  labelStyle?: CSSProperties;
};

type Source = "customer" | "party" | "";

function optionLabel(row: PartyOption) {
  const alias = row.alias?.trim();
  return alias ? `${row.name} (${alias})` : row.name;
}

/**
 * Customer + Party dropdowns side by side. Selecting either sets one counterparty.
 * Selecting Customer locks Party (and the reverse). Labels show name only.
 */
export function PartyCustomerSelectRow({
  customers,
  parties,
  value,
  onChange,
  disabled,
  required,
  returnTo,
  customerLabel = "Customer",
  partyLabel = "Party",
  fieldClassName = "input-gold w-full text-sm",
  labelClassName = "mb-1 block text-xs font-bold uppercase",
  labelStyle,
}: Props) {
  const [source, setSource] = useState<Source>(() => {
    if (!value) return "";
    if (customers.some((row) => row.id === value)) return "customer";
    if (parties.some((row) => row.id === value)) return "party";
    return "";
  });

  useEffect(() => {
    if (!value) {
      setSource("");
      return;
    }
    setSource((prev) => {
      if (prev === "customer" && customers.some((row) => row.id === value)) return "customer";
      if (prev === "party" && parties.some((row) => row.id === value)) return "party";
      if (customers.some((row) => row.id === value)) return "customer";
      if (parties.some((row) => row.id === value)) return "party";
      return "";
    });
  }, [value, customers, parties]);

  const customerSelected = source === "customer" && !!value;
  const partySelected = source === "party" && !!value;
  const customerValue = customerSelected ? value : "";
  const partyValue = partySelected ? value : "";
  const returnQuery = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : "";

  function pick(side: "customer" | "party", id: string, list: PartyOption[]) {
    if (!id) {
      setSource("");
      onChange("");
      return;
    }
    setSource(side);
    onChange(id, list.find((row) => row.id === id));
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className={labelClassName} style={labelStyle}>
            {customerLabel}
            {required ? " *" : ""}
          </label>
          <Link
            href={`/counterparties?add=customer${returnQuery}`}
            className={`shrink-0 text-[10px] font-semibold text-[var(--gs-primary)] hover:underline ${
              partySelected || disabled ? "pointer-events-none opacity-40" : ""
            }`}
          >
            + Add new
          </Link>
        </div>
        <select
          value={customerValue}
          disabled={disabled || partySelected}
          required={required && !value}
          onChange={(e) => pick("customer", e.target.value, customers)}
          className={`${fieldClassName}${
            disabled || partySelected
              ? " cursor-not-allowed bg-[var(--cream-dark)]/70 text-[var(--text-muted)] opacity-60"
              : ""
          }`}
          title={partySelected ? "Clear Party to choose a Customer" : undefined}
        >
          <option value="">Select customer...</option>
          {customers.map((row) => (
            <option key={row.id} value={row.id}>
              {optionLabel(row)}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className={labelClassName} style={labelStyle}>
            {partyLabel}
            {required ? " *" : ""}
          </label>
          <Link
            href={`/counterparties?add=party${returnQuery}`}
            className={`shrink-0 text-[10px] font-semibold text-[var(--gs-primary)] hover:underline ${
              customerSelected || disabled ? "pointer-events-none opacity-40" : ""
            }`}
          >
            + Add new
          </Link>
        </div>
        <select
          value={partyValue}
          disabled={disabled || customerSelected}
          required={required && !value}
          onChange={(e) => pick("party", e.target.value, parties)}
          className={`${fieldClassName}${
            disabled || customerSelected
              ? " cursor-not-allowed bg-[var(--cream-dark)]/70 text-[var(--text-muted)] opacity-60"
              : ""
          }`}
          title={customerSelected ? "Clear Customer to choose a Party" : undefined}
        >
          <option value="">Select party...</option>
          {parties.map((row) => (
            <option key={row.id} value={row.id}>
              {optionLabel(row)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
