"use client";

import { useState } from "react";
import { commitTypedCustomPurity } from "@/shared/purity/customPurities";
import { isSilverMetalCode } from "@/shared/purity/purityLists";
import { goldPurityLabel } from "@/shared/purity/goldPurity";
import { purityValueFromRow, type PurityRow } from "@/shared/purity/match";
import { ensurePurityRowAction } from "@/backend/actions/purity-actions";

type Props = {
  metalId: string;
  metalCode?: string | null;
  purities: PurityRow[];
  value: string;
  onChange: (purityId: string, purityRow?: PurityRow) => void;
  onPuritiesChange?: (purities: PurityRow[]) => void;
  onPendingChange?: (pending: boolean) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
};

/**
 * Gold Shop purity select — gold karats / silver 999·92.5 + Custom.
 * Stores Bullion purityId; ensures a Masters row when a standard/custom value is chosen.
 */
export function MetalPurityField({
  metalId,
  metalCode,
  purities,
  value,
  onChange,
  onPuritiesChange,
  onPendingChange,
  className = "input-gold text-xs",
  disabled,
  required,
  name,
}: Props) {
  const silver = isSilverMetalCode(metalCode);
  const metalKey = silver ? "silver" : "gold";
  const choices = purities.filter((row) => row.isActive !== false);
  const selected = purities.find((row) => row.id === value);
  const selectValue = choices.some((row) => row.id === value) ? value : "";
  const [customMetalId, setCustomMetalId] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolveAndSelect(purityValue: string) {
    setError(null);
    if (!metalId) {
      setError("Select a metal first");
      return;
    }
    setBusy(true);
    onPendingChange?.(true);
    try {
      const result = await ensurePurityRowAction(metalId, purityValue);
      if (!result.success || !result.data) {
        setError(result.error || "Could not save purity");
        return;
      }
      const row = result.data as PurityRow;
      const next = purities.some((purity) => purity.id === row.id)
        ? purities.map((purity) => purity.id === row.id ? row : purity)
        : [...purities, row];
      onPuritiesChange?.(next);
      onChange(row.id, row);
    } finally {
      setBusy(false);
      onPendingChange?.(false);
    }
  }

  function onSelectChange(next: string) {
    setError(null);
    if (next === "CUSTOM") {
      setCustomMetalId(metalId);
      setCustomText("");
      return;
    }
    const row = choices.find((choice) => choice.id === next);
    if (row) onChange(row.id, row);
  }

  function applyCustom() {
    const result = commitTypedCustomPurity(customText, metalKey);
    if ("error" in result && result.error) {
      setError(result.error);
      return;
    }
    if (!("purity" in result) || !result.purity) {
      setError("Enter a custom purity between 0 and 100");
      return;
    }
    setCustomMetalId(null);
    setCustomText("");
    void resolveAndSelect(result.purity);
  }

  if (customMetalId === metalId && !disabled) {
    return (
      <div className="space-y-1">
        {name ? <input type="hidden" name={name} value={value} /> : null}
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCustom();
              }
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as HTMLElement | null;
              if (nextTarget && e.currentTarget.parentElement?.contains(nextTarget)) return;
              if (customText.trim()) applyCustom();
            }}
            className={`${className} flex-1 font-mono`}
            placeholder="%"
            title="Percent, fineness, or karat — 8 or 8K, 91.6, 916"
            disabled={disabled || busy}
            autoFocus
          />
          <button
            type="button"
            onClick={applyCustom}
            disabled={disabled || busy}
            className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-bold"
            style={{ color: "#8b4513" }}
            title="Apply"
          >
            ✓
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomMetalId(null);
              setCustomText("");
              setError(null);
            }}
            disabled={disabled || busy}
            className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-bold"
            style={{ color: "#8b4513" }}
            title="Reset"
          >
            ✕
          </button>
        </div>
        {error && <p className="text-[10px] text-rose-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <select
        value={selectValue}
        onChange={(e) => onSelectChange(e.target.value)}
        className={className}
        disabled={disabled || busy || !metalId}
        required={required}
      >
        <option value="">Select purity…</option>
        {choices.map((row) => (
          <option key={row.id} value={row.id}>
            {silver ? purityValueFromRow(row, metalCode) : goldPurityLabel(row.label)}
          </option>
        ))}
        <option value="CUSTOM">Custom</option>
      </select>
      {selected?.isActive === false && (
        <p className="text-[10px] text-[var(--text-muted)]">Saved purity {selected.label} is disabled.</p>
      )}
      {error && <p className="text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
