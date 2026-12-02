"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { BANK_LEDGER_UNASSIGNED } from "@/shared/domain/ledger-constants";

type BankOption = {
  id: string;
  label: string;
  closingBalance?: string;
  active?: boolean;
};

/** Gold Shop Bank Ledger bank switch: All | SBI | HDFC | Not assigned. */
export function BankLedgerChips({
  value = "",
  banks,
  hasUnassigned = false,
  unassignedBalance = "0.00",
}: {
  value?: string;
  banks: BankOption[];
  hasUnassigned?: boolean;
  unassignedBalance?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (!banks.length && !hasUnassigned) return null;

  const options: Array<{ id: string; label: string }> = [
    { id: "", label: "All" },
    ...banks
      .filter((b) => b.active !== false || Number(b.closingBalance) || value === b.id)
      .map((b) => ({ id: b.id, label: b.label })),
    ...(hasUnassigned || value === BANK_LEDGER_UNASSIGNED
      ? [{ id: BANK_LEDGER_UNASSIGNED, label: "Not assigned" }]
      : []),
  ];

  return (
    <select
      aria-label="Bank"
      value={value || ""}
      onChange={(e) => {
        const next = e.target.value;
        const params = new URLSearchParams(searchParams.toString());
        if (next) params.set("bankAccountId", next);
        else params.delete("bankAccountId");
        router.push(`${pathname}?${params.toString()}`);
      }}
      className="h-10 w-[7.5rem] shrink-0 rounded-xl border border-[var(--gs-border)] bg-[#fdf8f0] px-1.5 text-sm font-bold text-[var(--brown)] focus:outline-none focus:ring-1 focus:ring-[var(--gs-primary)]"
      title={
        value === BANK_LEDGER_UNASSIGNED
          ? `Not assigned · ₹${unassignedBalance}`
          : undefined
      }
    >
      {options.map((option) => (
        <option key={option.id || "all"} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function LedgerBankCell({
  bankName,
  isOpening,
}: {
  bankName?: string | null;
  isOpening?: boolean;
}) {
  if (isOpening) return <span className="text-[var(--text-muted)]">—</span>;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[var(--gs-border)] bg-[#fdf8f0] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--brown)]">
      {bankName || "Not assigned"}
    </span>
  );
}
