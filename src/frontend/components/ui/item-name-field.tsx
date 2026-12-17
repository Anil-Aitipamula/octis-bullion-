"use client";

import { useState } from "react";
import { ensureItemNameAction } from "@/backend/actions/item-name-actions";
import {
  mergeItemNameOption,
  normalizeItemNameKey,
  normalizeItemNameLabel,
  type ItemNameOption,
} from "@/shared/utils/item-name";

const ADD_NEW_SENTINEL = "__ADD_NEW__";

type Props = {
  options: ItemNameOption[];
  value: string;
  onChange: (itemName: string) => void;
  onOptionsChange?: (next: ItemNameOption[]) => void;
  onPendingChange?: (pending: boolean) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  placeholder?: string;
  allowEmpty?: boolean;
};

/**
 * Global Item Name dropdown with inline "+ Add new" creator backed by item-name-service.
 * Selected or newly entered item names save globally so they stay available across Sales,
 * Purchases, Exchanges, Refines, and Counter.
 */
export function ItemNameField({
  options,
  value,
  onChange,
  onOptionsChange,
  onPendingChange,
  className = "input-gold text-xs",
  disabled,
  required,
  name,
  placeholder = "Select item name...",
  allowEmpty = true,
}: Props) {
  const [localOptions, setLocalOptions] = useState<ItemNameOption[]>([]);
  const [adding, setAdding] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mergedOptions = localOptions.reduce(
    (acc, item) => mergeItemNameOption(acc, item),
    options.filter((item) => item.isActive !== false),
  );

  const cleanValue = normalizeItemNameLabel(value);
  const matched = mergedOptions.find(
    (item) => normalizeItemNameKey(item.name) === normalizeItemNameKey(cleanValue),
  );
  const selectValue = matched ? matched.name : cleanValue;

  async function saveNewName(rawText: string) {
    const clean = normalizeItemNameLabel(rawText);
    if (!clean) {
      setError("Enter an item name");
      return;
    }

    setError(null);
    setBusy(true);
    onPendingChange?.(true);
    try {
      const result = await ensureItemNameAction(clean);
      if (!result.success || !result.data) {
        setError(result.error || "Could not save item name");
        return;
      }
      const saved = result.data as ItemNameOption;
      const next = mergeItemNameOption(mergedOptions, saved);
      setLocalOptions((prev) => mergeItemNameOption(prev, saved));
      onOptionsChange?.(next);
      onChange(saved.name);
      setAdding(false);
      setDraftName("");
    } finally {
      setBusy(false);
      onPendingChange?.(false);
    }
  }

  if (adding && !disabled) {
    return (
      <div className="space-y-1">
        {name ? <input type="hidden" name={name} value={cleanValue} /> : null}
        <div className="flex items-center gap-1">
          <input
            type="text"
            autoFocus
            value={draftName}
            disabled={busy}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void saveNewName(draftName);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setAdding(false);
                setDraftName("");
                setError(null);
              }
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as HTMLElement | null;
              if (nextTarget && e.currentTarget.parentElement?.contains(nextTarget)) return;
              if (normalizeItemNameLabel(draftName)) {
                void saveNewName(draftName);
              } else {
                setAdding(false);
                setDraftName("");
                setError(null);
              }
            }}
            placeholder="e.g. Necklace, Cast Bar"
            className={`${className} min-w-0 flex-1`}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveNewName(draftName)}
            className="rounded-lg border border-[#c9a96e] bg-[#fdf8f0] px-2.5 py-1.5 text-[11px] font-bold text-[#8b4513] hover:bg-[#f6ebd6] disabled:opacity-50"
          >
            {busy ? "…" : "Add"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setAdding(false);
              setDraftName("");
              setError(null);
            }}
            className="rounded-lg border border-[var(--gs-border)] px-2 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-white disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
        {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {name ? <input type="hidden" name={name} value={cleanValue} /> : null}
      <div className="flex items-center gap-1">
        <select
          value={selectValue}
          disabled={disabled || busy}
          required={required}
          onChange={(e) => {
            setError(null);
            const chosen = e.target.value;
            if (chosen === ADD_NEW_SENTINEL) {
              setAdding(true);
              setDraftName("");
              return;
            }
            onChange(chosen);
          }}
          className={`${className} min-w-0 flex-1`}
        >
          {allowEmpty ? <option value="">{placeholder}</option> : null}
          {!matched && cleanValue ? (
            <option value={cleanValue}>{cleanValue}</option>
          ) : null}
          {mergedOptions.map((item) => (
            <option key={item.id || item.name} value={item.name}>
              {item.name}
            </option>
          ))}
          {!disabled ? (
            <option value={ADD_NEW_SENTINEL}>+ Add new item…</option>
          ) : null}
        </select>
        {!disabled && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setAdding(true);
              setDraftName("");
            }}
            title="Add a new item name"
            className="shrink-0 rounded-lg border border-[#c9a96e] bg-[#fdf8f0] px-2 py-1.5 text-[11px] font-bold text-[#8b4513] hover:bg-[#f6ebd6] disabled:opacity-50"
          >
            + Add
          </button>
        )}
      </div>
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
    </div>
  );
}
