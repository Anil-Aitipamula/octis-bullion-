"use client";

import { useEffect, useMemo, useState } from "react";
import {
  commitTypedCustomPurity,
  isSavedCustomPurity,
  useCustomPurities,
} from "@/shared/purity/customPurities";
import {
  goldPurityChoices,
  isSilverMetalCode,
  silverPurityChoices,
} from "@/shared/purity/purityLists";
import { isKnownGoldPurity } from "@/shared/purity/goldPurity";
import { findPurityRow, purityValueFromRow, type PurityRow } from "@/shared/purity/match";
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
  const extras = useCustomPurities(metalKey);
  const choices = useMemo(
    () => (silver ? silverPurityChoices(extras) : goldPurityChoices(extras)),
    [silver, extras],
  );

  const selectedRow = purities.find((p) => p.id === value);
  const selectedValue = purityValueFromRow(selectedRow, metalCode) || "";
  const isPreset =
    !selectedValue ||
    choices.some((c) => c.value === selectedValue) ||
    (silver
      ? isSavedCustomPurity(selectedValue, "silver")
      : isKnownGoldPurity(selectedValue) || isSavedCustomPurity(selectedValue, "gold"));

  const [mode, setMode] = useState<"list" | "custom">(isPreset ? "list" : "custom");
  const [customText, setCustomText] = useState(isPreset ? "" : selectedValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isPreset && selectedValue) {
      setMode("custom");
      setCustomText(selectedValue);
    } else if (mode === "custom" && !customText) {
      /* keep custom editor open while typing */
    } else if (isPreset && mode === "list") {
      /* ok */
    } else if (isPreset && selectedValue) {
      setMode("list");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, metalCode, selectedValue, isPreset]);

  async function resolveAndSelect(purityValue: string) {
    setError(null);
    if (!metalId) {
      setError("Select a metal first");
      return;
    }
    const existing = findPurityRow(purities, purityValue, metalCode);
    if (existing) {
      onChange(existing.id, existing);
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
      const next = [
        ...purities.filter((p) => p.id !== row.id),
        { ...row, isActive: true },
      ];
      onPuritiesChange?.(next);
      onChange(row.id, row);
    } finally {
      setBusy(false);
      onPendingChange?.(false);
    }
  }

  function onSelectChange(next: string) {
    if (next === "CUSTOM" || next === "custom") {
      setMode("custom");
      setCustomText("");
      return;
    }
    setMode("list");
    void resolveAndSelect(next);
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
    setMode("list");
    setCustomText("");
    void resolveAndSelect(result.purity);
  }

  if (mode === "custom") {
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
              setMode("list");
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

  const selectValue = choices.some((c) => c.value === selectedValue)
    ? selectedValue
    : selectedValue
      ? selectedValue
      : "";

  return (
    <div className="space-y-1">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <select
        value={selectValue}
        onChange={(e) => onSelectChange(e.target.value)}
        className={className}
        disabled={disabled || busy || !metalId}
        required={required && !value}
      >
        <option value="">Select purity…</option>
        {choices.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {selectedValue && !choices.some((c) => c.value === selectedValue) && (
          <option value={selectedValue}>{selectedRow?.label || selectedValue}</option>
        )}
        <option value="CUSTOM">Custom</option>
      </select>
      {error && <p className="text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
