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

/** Format grams with up to 3 decimal places. */
export function formatGrams(weight: number | string | null | undefined): string {
  const n = Number(weight ?? 0);
  return `${n.toFixed(3)} g`;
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

const SHOP_TIME_ZONE = "Asia/Kolkata";

function asDate(date: Date | string | null | undefined): Date | null {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Format a date to DD/MM/YYYY in the shop calendar. */
export function formatDate(date: Date | string | null | undefined): string {
  const d = asDate(date);
  if (!d) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: SHOP_TIME_ZONE,
  });
}

/** Format a clock time in the shop timezone so server and browser match. */
export function formatTime(date: Date | string | null | undefined): string {
  const d = asDate(date);
  if (!d) return "-";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: SHOP_TIME_ZONE,
  });
}

/** Format a date and time in the shop timezone so server and browser match. */
export function formatDateTime(date: Date | string | null | undefined): string {
  const d = asDate(date);
  if (!d) return "-";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: SHOP_TIME_ZONE,
  });
}
