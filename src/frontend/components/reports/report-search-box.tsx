"use client";

import { Search } from "lucide-react";

export function ReportSearchBox({
  value,
  onChange,
  placeholder = "Search report",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="relative">
      <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 w-44 rounded-xl border border-[var(--gs-border)] bg-[#fdf8f0] pl-7 pr-2 text-xs"
      />
    </label>
  );
}
