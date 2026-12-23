"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteItemNameAction, ensureItemNameAction } from "@/backend/actions/item-name-actions";
import {
  mergeItemNameOption,
  normalizeItemNameKey,
  normalizeItemNameLabel,
  type ItemNameOption,
} from "@/shared/utils/item-name";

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
  /** Exchange: Tab opens the saved item-name list instead of moving to the next field. */
  openOnTab?: boolean;
};

/**
 * Global Item Name list with inline "+ Add" and a trash button on each saved name.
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
  openOnTab = false,
}: Props) {
  const [localOptions, setLocalOptions] = useState<ItemNameOption[]>([]);
  const [removedKeys, setRemovedKeys] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const mergedOptions = useMemo(() => {
    const removed = new Set(removedKeys);
    return localOptions.reduce(
      (acc, item) => mergeItemNameOption(acc, item),
      options.filter(
        (item) =>
          item.isActive !== false && !removed.has(normalizeItemNameKey(item.name)),
      ),
    );
  }, [localOptions, options, removedKeys]);

  const cleanValue = normalizeItemNameLabel(value);
  const matched = mergedOptions.find(
    (item) => normalizeItemNameKey(item.name) === normalizeItemNameKey(cleanValue),
  );
  const displayValue = matched ? matched.name : cleanValue;

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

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
      setRemovedKeys((prev) => prev.filter((key) => key !== normalizeItemNameKey(saved.name)));
      onOptionsChange?.(next);
      onChange(saved.name);
      setAdding(false);
      setDraftName("");
      setOpen(false);
    } finally {
      setBusy(false);
      onPendingChange?.(false);
    }
  }

  async function removeName(rawName: string) {
    const clean = normalizeItemNameLabel(rawName);
    if (!clean || disabled) return;
    if (!window.confirm(`Remove "${clean}" from the item name list?`)) return;

    setError(null);
    setBusy(true);
    onPendingChange?.(true);
    try {
      const result = await deleteItemNameAction(clean);
      if (!result.success) {
        setError(result.error || "Could not remove item name");
        return;
      }
      const key = normalizeItemNameKey(clean);
      setRemovedKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setLocalOptions((prev) =>
        prev.filter((item) => normalizeItemNameKey(item.name) !== key),
      );
      onOptionsChange?.(
        mergedOptions.filter((item) => normalizeItemNameKey(item.name) !== key),
      );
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
    <div ref={wrapRef} className="relative space-y-1">
      {name ? <input type="hidden" name={name} value={cleanValue} /> : null}
      {required ? (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          readOnly
          value={cleanValue}
          className="pointer-events-none absolute h-0 w-0 opacity-0"
        />
      ) : null}
      <div className="flex items-center gap-1">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled || busy}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key === "Tab" && openOnTab && !event.shiftKey && !open) {
              event.preventDefault();
              setHighlight(0);
              setOpen(true);
              return;
            }
            if (event.key === "Tab" && open) {
              setOpen(false);
              return;
            }
            if (!open) return;
            if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlight((current) =>
                mergedOptions.length === 0 ? 0 : (current + 1) % mergedOptions.length,
              );
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlight((current) =>
                mergedOptions.length === 0
                  ? 0
                  : (current - 1 + mergedOptions.length) % mergedOptions.length,
              );
              return;
            }
            if (event.key === "Enter") {
              const choice = mergedOptions[highlight];
              if (!choice) return;
              event.preventDefault();
              onChange(choice.name);
              setOpen(false);
            }
          }}
          className={`${className} min-w-0 flex-1 text-left ${
            disabled ? "cursor-not-allowed opacity-60" : ""
          }`}
        >
          <span className={displayValue ? "" : "text-[var(--text-muted)]"}>
            {displayValue || placeholder}
          </span>
        </button>
        {!disabled && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setAdding(true);
              setDraftName("");
              setOpen(false);
            }}
            title="Add a new item name"
            className="shrink-0 rounded-lg border border-[#c9a96e] bg-[#fdf8f0] px-2 py-1.5 text-[11px] font-bold text-[#8b4513] hover:bg-[#f6ebd6] disabled:opacity-50"
          >
            + Add
          </button>
        )}
      </div>
      {open && !disabled ? (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border bg-white shadow-xl"
          style={{ borderColor: "#e8c990" }}
        >
          {allowEmpty ? (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="w-full border-b px-3 py-2 text-left text-xs text-[var(--text-muted)] hover:bg-[#fdf8f0]"
              style={{ borderColor: "#f5e6c8" }}
            >
              {placeholder}
            </button>
          ) : null}
          {!matched && cleanValue ? (
            <div
              className="flex items-center justify-between gap-2 border-b px-3 py-2"
              style={{ borderColor: "#f5e6c8" }}
            >
              <button
                type="button"
                onClick={() => {
                  onChange(cleanValue);
                  setOpen(false);
                }}
                className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-[var(--brown)]"
              >
                {cleanValue}
              </button>
            </div>
          ) : null}
          {mergedOptions.length === 0 && (matched || !cleanValue) ? (
            <p className="px-3 py-2 text-xs text-[var(--text-muted)]">No saved item names</p>
          ) : (
            mergedOptions.map((item, index) => {
              const selected =
                normalizeItemNameKey(item.name) === normalizeItemNameKey(cleanValue);
              const active = openOnTab && index === highlight;
              return (
                <div
                  key={item.id || item.name}
                  className={`flex items-center gap-1 border-b px-2 py-1 last:border-b-0 ${
                    selected || active ? "bg-[#fdf8f0]" : "hover:bg-[#fdf8f0]"
                  }`}
                  style={{ borderColor: "#f5e6c8" }}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(item.name);
                      setOpen(false);
                    }}
                    className="min-w-0 flex-1 truncate px-1 py-1 text-left text-xs font-semibold text-[var(--brown)]"
                  >
                    {item.name}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    title={`Remove ${item.name}`}
                    aria-label={`Remove ${item.name}`}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      void removeName(item.name);
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-600 hover:bg-red-500/10 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : null}
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
    </div>
  );
}
