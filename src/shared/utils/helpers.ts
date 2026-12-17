import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind class strings safely */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a number as INR currency */
export function formatCurrency(amount: number | string | null | undefined): string {
  const n = Number(amount ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/** Format grams with 4 decimal precision */
export function formatGrams(weight: number | string | null | undefined): string {
  const n = Number(weight ?? 0);
  return `${n.toFixed(4)} g`;
}

/** Label used in party selectors: serial, name, and alias when present. */
export function formatPartyLabel(party: {
  name: string;
  serialNumber?: string | null;
  alias?: string | null;
}): string {
  const alias = party.alias?.trim();
  const serial = party.serialNumber?.trim();
  const name = alias ? `${party.name} (${alias})` : party.name;
  return serial ? `${serial} · ${name}` : name;
}

/** Format a date to DD/MM/YYYY */
export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });
}
