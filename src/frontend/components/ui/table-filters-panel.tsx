"use client";

import React from "react";
import { SlidersHorizontal, RotateCcw, ChevronUp } from "lucide-react";

export function TableFilterToggleButton({
  open,
  activeCount,
  onToggle,
  onReset,
}: {
  open: boolean;
  activeCount: number;
  onToggle: () => void;
  onReset?: () => void;
}) {
  return (
    <div className="inline-flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
          open || activeCount > 0
            ? "border-[var(--gs-primary)] bg-[var(--gs-primary)]/10 text-[var(--brown)]"
            : "border-[var(--gs-border)] bg-[var(--bg-card)] text-[var(--brown)] hover:bg-[var(--cream)]"
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
        <span>Filters</span>
        {activeCount > 0 && (
          <span className="rounded-full bg-[var(--gs-primary)] px-1.5 py-px text-[10px] font-bold text-white">
            {activeCount}
          </span>
        )}
        {open && <ChevronUp className="h-3 w-3 opacity-70" />}
      </button>
      {activeCount > 0 && onReset && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] px-2.5 text-[11px] font-semibold text-[var(--brown-light)] hover:bg-[var(--cream)] hover:text-[var(--brown)] cursor-pointer"
          title="Reset all filters"
        >
          <RotateCcw className="h-3 w-3" />
          Clear
        </button>
      )}
    </div>
  );
}

export function TableFiltersDrawer({
  open,
  activeCount,
  onReset,
  children,
}: {
  open: boolean;
  activeCount: number;
  onReset: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="table-filters-drawer rounded-xl border border-[var(--gs-border)] bg-[var(--cream)]/55 p-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown)]">
          Field filters{activeCount > 0 ? ` · ${activeCount} active` : ""}
        </span>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--gs-primary)] hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset all filters
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2.5 min-[22.5rem]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        {children}
      </div>
    </div>
  );
}

export function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--brown-light)]">
        {label}
      </span>
      {children}
    </label>
  );
}

export function FilterRangeField({
  label,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  minPlaceholder = "Min",
  maxPlaceholder = "Max",
}: {
  label: string;
  minValue: string;
  maxValue: string;
  onMinChange: (next: string) => void;
  onMaxChange: (next: string) => void;
  minPlaceholder?: string;
  maxPlaceholder?: string;
}) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--brown-light)]">
        {label}
      </span>
      <div className="grid grid-cols-2 gap-1">
        <input
          type="text"
          inputMode="decimal"
          value={minValue}
          onChange={(e) => onMinChange(e.target.value)}
          placeholder={minPlaceholder}
          className="input-gold h-8 min-w-0 px-2 font-mono text-[11px]"
        />
        <input
          type="text"
          inputMode="decimal"
          value={maxValue}
          onChange={(e) => onMaxChange(e.target.value)}
          placeholder={maxPlaceholder}
          className="input-gold h-8 min-w-0 px-2 font-mono text-[11px]"
        />
      </div>
    </div>
  );
}
