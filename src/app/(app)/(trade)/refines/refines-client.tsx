"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  saveRefineAction,
  saveAndPostRefineAction,
  postRefineAction,
  cancelRefineAction,
  getUnrefinedPoolAction,
  createRefinePLTransferAction,
  cancelRefinePLTransferAction,
} from "@/backend/actions/refine-actions";
import { DeleteRecordDialog, RecordAction } from "@/frontend/components/ui/record-dialogs";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { inDateRange, shopCalendarDay, shopDayKey } from "@/shared/utils/dates";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { ItemNameField } from "@/frontend/components/ui/item-name-field";
import type { ItemNameOption } from "@/shared/utils/item-name";
import { findPurityRow, type PurityRow } from "@/shared/purity/match";
import { formatGrams } from "@/shared/utils/helpers";

interface Party {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
}

interface MetalOption {
  id: string;
  name: string;
  code: string;
}

interface PurityOption {
  id: string;
  metalId: string;
  label: string;
  fineness?: string | number;
  isActive?: boolean;
}

interface TransferRow {
  id: string;
  transferDate: string;
  amount: string;
  destinationAccount: string;
  status: "PENDING_APPROVAL" | "CANCELLED";
  reference: string;
  cancelReason: string;
}

interface RefineRow {
  id: string;
  voucherNumber: string;
  date: string;
  metalId: string;
  inputMetalId: string;
  outputMetalId: string;
  inputPurityId: string;
  outputPurityId: string;
  metalName: string;
  metalCode: string;
  counterpartyId: string;
  partyName: string;
  contactNumber: string;
  itemName: string;
  outWeight: string;
  outFine: string;
  touch: string;
  inFine: string;
  actualTouch: string;
  actualFine: string;
  loss: string;
  inputWeight: string;
  refiningCharge: string;
  reference: string;
  notes: string;
  cancelReason: string;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  plTransfers: TransferRow[];
  sourceExchangeItemIds: string[];
}

function safeDec(value: string) {
  const raw = value.trim();
  if (!raw || raw === "-" || raw === ".") return null;
  try {
    const n = new Decimal(raw);
    return n.isFinite() ? n : null;
  } catch {
    return null;
  }
}

export function RefinesClient({
  role,
  parties,
  metals,
  purities,
  initialItemNames,
  entries,
}: {
  role: string;
  parties: Party[];
  metals: MetalOption[];
  purities: PurityOption[];
  initialItemNames: ItemNameOption[];
  entries: RefineRow[];
}) {
  const [itemNames, setItemNames] = useState<ItemNameOption[]>(initialItemNames);
  useEffect(() => {
    setItemNames(initialItemNames);
  }, [initialItemNames]);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "POSTED" | "CANCELLED" | "">("");
  const { dateFrom, dateTo, clear } = useUrlDateRange();
  const [search, setSearch] = useState("");
  const [voucherNumber, setVoucherNumber] = useState("");
  const [date, setDate] = useState("");
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [itemName, setItemName] = useState("");
  const [outWeight, setOutWeight] = useState("");
  const [outFine, setOutFine] = useState("");
  const [touch, setTouch] = useState("");
  const [inFine, setInFine] = useState("");
  const [actualTouch, setActualTouch] = useState("");
  const [actualFine, setActualFine] = useState("");
  const [loss, setLoss] = useState("");
  const [outputMetalId, setOutputMetalId] = useState("");
  const [outputPurityId, setOutputPurityId] = useState("");
  const [outputPurities, setOutputPurities] = useState<PurityRow[]>([]);
  const [refiningCharge, setRefiningCharge] = useState("");
  const [inputWeight, setInputWeight] = useState("");
  const [inputPurityId, setInputPurityId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [poolLines, setPoolLines] = useState(0);
  const [transferAmount, setTransferAmount] = useState("");
  const [destinationAccount, setDestinationAccount] = useState("");
  const [transferError, setTransferError] = useState("");
  const [cancelTransferId, setCancelTransferId] = useState("");
  const [cancelTransferReason, setCancelTransferReason] = useState("");
  const [deleting, setDeleting] = useState<RefineRow | null>(null);
  const [viewOnly, setViewOnly] = useState(false);

  const metal = metals.find((m) => m.id === metalId);
  const outputMetal = metals.find((m) => m.id === (outputMetalId || metalId));
  const isAdmin = role === "ADMIN";
  const locked = viewOnly || status === "CANCELLED" || (status === "POSTED" && !isAdmin);
  const selectedEntry = entries.find((entry) => entry.id === editingId);
  const selectedTransfers = selectedEntry?.plTransfers || [];

  useEffect(() => {
    if (open) formRef.current?.scrollIntoView({ block: "start" });
  }, [open, editingId, viewOnly]);

  const profitLoss = useMemo(() => {
    const inn = safeDec(inFine);
    const out = safeDec(outFine);
    if (!inn || !out) return null;
    return inn.minus(out);
  }, [inFine, outFine]);

  const recoveryDiff = useMemo(() => {
    const inn = safeDec(inFine);
    const actual = safeDec(actualFine);
    if (!inn || !actual) return null;
    return inn.minus(actual);
  }, [inFine, actualFine]);

  useEffect(() => {
    const mid = outputMetalId || metalId;
    setOutputPurities(
      purities
        .filter((p) => p.metalId === mid)
        .map((p) => ({ id: p.id, label: p.label, fineness: p.fineness, isActive: p.isActive })),
    );
  }, [outputMetalId, metalId, purities]);

  function applyPool(data: {
    itemName: string;
    outWeight: string;
    outFine: string;
    actualFine: string;
    touch: string;
    actualTouch: string;
    sourceExchangeItemIds: string[];
  }) {
    setItemName(data.itemName);
    setOutWeight(data.outWeight);
    setOutFine(data.outFine);
    setActualFine(data.actualFine);
    setTouch(data.touch);
    setActualTouch(data.actualTouch);
    setSourceIds(data.sourceExchangeItemIds || []);
    setPoolLines(data.sourceExchangeItemIds?.length || 0);
  }

  function loadPoolForMetal(nextMetalId: string, excludeId?: string) {
    if (!nextMetalId) return;
    startTransition(async () => {
      const res = await getUnrefinedPoolAction(nextMetalId, excludeId);
      if (!res.success || !res.data) {
        setError(res.error || "No unrefined stock");
        setSourceIds([]);
        setPoolLines(0);
        return;
      }
      setError("");
      applyPool(res.data);
      const m = metals.find((row) => row.id === nextMetalId);
      const rows = purities
        .filter((p) => p.metalId === nextMetalId)
        .map((p) => ({ id: p.id, label: p.label, fineness: p.fineness, isActive: p.isActive }));
      const want = m?.code?.toUpperCase() === "SILVER" ? "999" : "24K";
      const refined = findPurityRow(rows, want, m?.code);
      setOutputMetalId(nextMetalId);
      setOutputPurityId(refined?.id || rows.find((row) => row.isActive !== false)?.id || "");
    });
  }

  function recalcFromOutWeight(nextGross: string) {
    setOutWeight(nextGross);
    const g = safeDec(nextGross);
    const t = safeDec(touch);
    const at = safeDec(actualTouch);
    if (g && t) setOutFine(g.times(t).div(100).toDecimalPlaces(4).toFixed(4));
    if (g && at) setActualFine(g.times(at).div(100).toDecimalPlaces(4).toFixed(4));
  }

  function recalcFromTouch(nextTouch: string) {
    setTouch(nextTouch);
    const g = safeDec(outWeight);
    const t = safeDec(nextTouch);
    if (g && t) setOutFine(g.times(t).div(100).toDecimalPlaces(4).toFixed(4));
  }

  function recalcFromActualTouch(next: string) {
    setActualTouch(next);
    const g = safeDec(outWeight);
    const at = safeDec(next);
    if (g && at) setActualFine(g.times(at).div(100).toDecimalPlaces(4).toFixed(4));
  }

  function recalcFromOutFine(next: string) {
    setOutFine(next);
    const g = safeDec(outWeight);
    const f = safeDec(next);
    if (g && g.gt(0) && f) setTouch(f.div(g).times(100).toDecimalPlaces(4).toFixed(4));
  }

  function recalcFromActualFine(next: string) {
    setActualFine(next);
    const g = safeDec(outWeight);
    const f = safeDec(next);
    if (g && g.gt(0) && f) setActualTouch(f.div(g).times(100).toDecimalPlaces(4).toFixed(4));
  }

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (entry.status === "CANCELLED") return false;
      if (!inDateRange(entry.date, dateFrom, dateTo)) return false;
      if (!query) return true;
      return [entry.voucherNumber, entry.partyName, entry.contactNumber, entry.itemName, entry.metalName]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [entries, dateFrom, dateTo, search]);

  function resetForm() {
    setViewOnly(false);
    setEditingId("");
    setStatus("");
    setVoucherNumber(`RF-${Date.now().toString().slice(-6)}`);
    setDate(shopCalendarDay(new Date()));
    const mid = metals[0]?.id || "";
    setMetalId(mid);
    setCounterpartyId("");
    setPartyName("");
    setContactNumber("");
    setItemName("");
    setOutWeight("");
    setOutFine("");
    setTouch("");
    setInFine("");
    setActualTouch("");
    setActualFine("");
    setLoss("");
    setOutputMetalId(mid);
    setOutputPurityId("");
    setRefiningCharge("");
    setInputWeight("");
    setInputPurityId("");
    setReference("");
    setNotes("");
    setSourceIds([]);
    setPoolLines(0);
    setTransferAmount("");
    setDestinationAccount("");
    setTransferError("");
    setCancelTransferId("");
    setCancelTransferReason("");
    setError("");
    setOpen(true);
    if (mid) loadPoolForMetal(mid);
  }

  function loadEntry(entry: RefineRow, readOnly = false) {
    setViewOnly(readOnly);
    setEditingId(entry.id);
    setStatus(entry.status || "DRAFT");
    setVoucherNumber(entry.voucherNumber);
    setDate(shopDayKey(entry.date));
    setMetalId(entry.metalId);
    setCounterpartyId(entry.counterpartyId);
    setPartyName(entry.partyName);
    setContactNumber(entry.contactNumber);
    setItemName(entry.itemName);
    setOutWeight(entry.outWeight);
    setOutFine(entry.outFine);
    setTouch(entry.touch);
    setInFine(entry.inFine);
    setActualTouch(entry.actualTouch);
    setActualFine(entry.actualFine);
    setLoss(entry.loss);
    setOutputMetalId(entry.outputMetalId || entry.metalId);
    setOutputPurityId(entry.outputPurityId);
    setRefiningCharge(entry.refiningCharge);
    setInputWeight(entry.inputWeight);
    setInputPurityId(entry.inputPurityId);
    setReference(entry.reference);
    setNotes(entry.notes);
    setSourceIds(entry.sourceExchangeItemIds || []);
    setPoolLines(entry.sourceExchangeItemIds?.length || 0);
    setTransferAmount("");
    setDestinationAccount("");
    setTransferError("");
    setCancelTransferId("");
    setCancelTransferReason("");
    setError("");
    setOpen(true);
  }

  function payload() {
    return {
      id: editingId || undefined,
      voucherNumber,
      date,
      metalId,
      inputMetalId: selectedEntry?.metalId === metalId ? selectedEntry.inputMetalId || metalId : metalId,
      inputPurityId: inputPurityId || undefined,
      outputMetalId: outputMetalId || metalId,
      outputPurityId: outputPurityId || undefined,
      counterpartyId: counterpartyId || undefined,
      partyName: partyName || "Refinery",
      contactNumber,
      itemName,
      outWeight,
      outFine,
      touch,
      inFine,
      actualTouch,
      actualFine,
      loss,
      refiningCharge,
      inputWeight,
      reference,
      notes,
      sourceExchangeItemIds: sourceIds,
    };
  }

  function saveDraft() {
    startTransition(async () => {
      const result = await saveRefineAction(payload());
      if (!result.success) {
        setError(result.error || "Save failed");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function savePost() {
    startTransition(async () => {
      const result = await saveAndPostRefineAction(payload());
      if (!result.success) {
        setError(result.error || "Post failed");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  const field =
    "input-gold input-gold-sm w-full";
  const labelClass = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-1 flex-wrap items-end gap-2">
          <DateFilterBar />
          <label className="min-w-[12rem] flex-1">
            <span className={labelClass}>Search</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Party, item, voucher"
              className={field}
            />
          </label>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              clear();
              setSearch("");
            }}
            className="rounded-xl border border-[var(--gs-border)] px-3 py-2 text-xs font-semibold text-[var(--brown)]"
          >
            View all
          </button>
          <button type="button" onClick={resetForm} className="btn-gold rounded-xl px-4 py-2 text-xs font-semibold">
            New Refine
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb]">
        <table className="table-gold w-full text-left text-xs">
          <thead>
            <tr>
              <th>Date</th>
              <th>Voucher</th>
              <th>Party</th>
              <th>Metal</th>
              <th className="text-right">Out wt</th>
              <th className="text-right">Out fine</th>
              <th className="text-right">In fine</th>
              <th className="text-right">P/L</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map((entry) => {
              const pl = safeDec(entry.inFine)?.minus(safeDec(entry.outFine) || 0) || null;
              return (
                <tr key={entry.id}>
                  <td>{shopDayKey(entry.date)}</td>
                  <td className="font-mono">{entry.voucherNumber}</td>
                  <td>{entry.partyName}</td>
                  <td style={{ color: entry.metalCode === "SILVER" ? "#9CA3AF" : "#C59A58" }}>
                    {entry.metalName}
                  </td>
                  <td className="text-right font-mono">{entry.outWeight}</td>
                  <td className="text-right font-mono">{entry.outFine}</td>
                  <td className="text-right font-mono">{entry.inFine}</td>
                  <td
                    className={`text-right font-mono font-semibold ${
                      pl && pl.gt(0) ? "text-green-700" : pl && pl.lt(0) ? "text-red-600" : ""
                    }`}
                  >
                    {pl ? pl.toFixed(4) : "—"}
                  </td>
                  <td>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        entry.status === "POSTED"
                          ? "bg-green-500/10 text-green-700"
                          : entry.status === "DRAFT"
                            ? "bg-amber-500/10 text-amber-700"
                            : "bg-red-500/10 text-red-700"
                      }`}
                    >
                      {entry.status || "DRAFT"}
                    </span>
                  </td>
                  <td className="space-x-2 text-right whitespace-nowrap">
                    {(entry.status === "DRAFT" || (entry.status === "POSTED" && isAdmin)) && (
                      <RecordAction action="edit" label={"Edit refine " + entry.voucherNumber} onClick={() => loadEntry(entry)} />
                    )}
                    <RecordAction action="view" label={"View refine " + entry.voucherNumber} onClick={() => loadEntry(entry, true)} />
                    {(entry.status === "DRAFT" || (entry.status === "POSTED" && isAdmin)) && (
                      <RecordAction action="delete" label={"Delete refine " + entry.voucherNumber} onClick={() => setDeleting(entry)} disabled={pending} />
                    )}
                    {entry.status === "DRAFT" && (
                      <button
                        type="button"
                        className="font-semibold text-[var(--brown)]"
                        onClick={() =>
                          startTransition(async () => {
                            const result = await postRefineAction({ refineId: entry.id });
                            if (!result.success) setError(result.error || "Post failed");
                            router.refresh();
                          })
                        }
                      >
                        Post
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="py-8 text-center text-[var(--text-muted)]">
                  No refining records in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {error && !open && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {deleting && (
        <DeleteRecordDialog
          record={deleting.voucherNumber}
          posted={deleting.status === "POSTED"}
          onClose={() => setDeleting(null)}
          onDelete={async (reason) => {
            const result = await cancelRefineAction({ refineId: deleting.id, reason });
            if (result.success) {
              if (editingId === deleting.id) setOpen(false);
              router.refresh();
            }
            return result;
          }}
        />
      )}

      {open && (
        <form
          ref={formRef}
          className="space-y-3 rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked) saveDraft();
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {editingId ? viewOnly ? "View Refine" : "Edit Refine" : "New Refine"}
                {status ? (
                  <span className="ml-2 rounded-full bg-[var(--cream)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
                    {status}
                  </span>
                ) : null}
              </h2>
              {viewOnly ? (
                <p className="text-xs text-[var(--brown-light)]">
                  {partyName}{contactNumber ? ` · ${contactNumber}` : ""}
                  {selectedEntry?.cancelReason ? ` · ${selectedEntry.cancelReason}` : ""}
                </p>
              ) : (
                <p className="text-[10px] text-[var(--text-muted)]">
                  Autofill from available Exchange unrefined stock · enter In Fine · Save & Post
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[var(--text-muted)]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="col-span-2">
              <span className={labelClass}>Metal</span>
              <div className="flex gap-1">
                {metals.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setMetalId(option.id);
                      if (metalId !== option.id) setInputPurityId("");
                      loadPoolForMetal(option.id, editingId || undefined);
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold ${
                      metalId === option.id
                        ? "border-[var(--gs-primary)] bg-[var(--gs-primary)] text-white"
                        : "border-[var(--gs-border)] text-[var(--brown)]"
                    }`}
                  >
                    {option.name}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                {poolLines > 0
                  ? `${poolLines} unrefined Exchange line(s) available`
                  : "No unconsumed Exchange stock for this metal"}
              </p>
            </div>
            <label>
              <span className={labelClass}>Date</span>
              <input
                type="date"
                required
                disabled={locked}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={field}
              />
            </label>
            <label>
              <span className={labelClass}>Voucher</span>
              <input
                required
                disabled={locked}
                value={voucherNumber}
                onChange={(e) => setVoucherNumber(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="sm:col-span-2">
              <span className={labelClass}>Party</span>
              <select
                disabled={locked}
                value={counterpartyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCounterpartyId(id);
                  const party = parties.find((row) => row.id === id);
                  if (party) {
                    setPartyName(party.name);
                    setContactNumber(party.phone || "");
                  }
                }}
                className={field}
              >
                <option value="">Select party (optional)...</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-2">
              <span className={labelClass}>Item name</span>
              <ItemNameField
                options={itemNames}
                value={itemName}
                onChange={setItemName}
                onOptionsChange={setItemNames}
                disabled={locked}
                className={field}
              />
            </div>
          </div>

          <div
            className="grid grid-cols-2 gap-2 rounded-xl border p-3 sm:grid-cols-3"
            style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
          >
            <label>
              <span className={labelClass}>Out Wt (g)</span>
              <input
                disabled={locked}
                value={outWeight}
                onChange={(e) => recalcFromOutWeight(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>Out Fine (g)</span>
              <input
                disabled={locked}
                value={outFine}
                onChange={(e) => recalcFromOutFine(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>Touch %</span>
              <input
                disabled={locked}
                value={touch}
                onChange={(e) => recalcFromTouch(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>A. Fine (g)</span>
              <input
                disabled={locked}
                value={actualFine}
                onChange={(e) => recalcFromActualFine(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>A. Touch %</span>
              <input
                disabled={locked}
                value={actualTouch}
                onChange={(e) => recalcFromActualTouch(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>In Fine (g)</span>
              <input
                disabled={locked}
                required
                value={inFine}
                onChange={(e) => setInFine(e.target.value)}
                placeholder="Enter recovered fine"
                className={`${field} font-mono`}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label>
              <span className={labelClass}>Output purity (refined)</span>
              <MetalPurityField
                metalId={outputMetalId || metalId}
                metalCode={outputMetal?.code || metal?.code}
                purities={outputPurities}
                value={outputPurityId}
                onChange={setOutputPurityId}
                onPuritiesChange={setOutputPurities}
                className={field}
                disabled={locked}
              />
            </label>
            <label>
              <span className={labelClass}>Refining charge</span>
              <input
                disabled={locked}
                value={refiningCharge}
                onChange={(e) => setRefiningCharge(e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>Loss (optional)</span>
              <input
                disabled={locked}
                value={loss}
                onChange={(e) => setLoss(e.target.value)}
                placeholder="If known"
                className={`${field} font-mono`}
              />
            </label>
            <label>
              <span className={labelClass}>Reference</span>
              <input disabled={locked} value={reference} onChange={(e) => setReference(e.target.value)} className={field} />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[var(--gs-border)] bg-white/80 px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">
                Profit / Loss (In Fine − Out Fine)
              </p>
              <p
                className={`mt-1 font-mono text-sm font-bold ${
                  profitLoss && profitLoss.gt(0)
                    ? "text-green-700"
                    : profitLoss && profitLoss.lt(0)
                      ? "text-red-600"
                      : "text-[var(--text-primary)]"
                }`}
              >
                {profitLoss ? `${formatGrams(profitLoss.toFixed(4))}` : "—"}
                {profitLoss && profitLoss.gt(0) ? " · Profit" : null}
                {profitLoss && profitLoss.lt(0) ? " · Loss" : null}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--gs-border)] bg-white/80 px-3 py-2">
              <p className="text-[10px] font-bold uppercase text-[var(--brown-light)]">
                Recovery Diff (In Fine − A. Fine)
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)]">
                {recoveryDiff ? formatGrams(recoveryDiff.toFixed(4)) : "—"}
              </p>
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="grid gap-2 sm:grid-cols-3">
            {inputWeight && (
              <label>
                <span className={labelClass}>Input weight</span>
                <input disabled={locked} value={inputWeight} onChange={(e) => setInputWeight(e.target.value)} className={field} />
              </label>
            )}
            <label className="sm:col-span-2">
              <span className={labelClass}>Notes</span>
              <textarea disabled={locked} value={notes} onChange={(e) => setNotes(e.target.value)} className={field} />
            </label>
          </div>

          {!locked && (
            <div className="flex flex-wrap justify-end gap-2">
              {selectedEntry && (
                <RecordAction action="delete" label={"Delete refine " + selectedEntry.voucherNumber} onClick={() => setDeleting(selectedEntry)} disabled={pending} />
              )}
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl border border-[var(--gs-primary)] px-4 py-2 text-xs font-bold text-[var(--gs-primary)]"
              >
                {status === "POSTED" ? "Save Changes" : "Save Draft"}
              </button>
              {status !== "POSTED" && <button
                type="button"
                disabled={pending}
                onClick={savePost}
                className="btn-gold rounded-xl px-4 py-2 text-xs font-bold"
              >
                Save & Post
              </button>}
            </div>
          )}



          {(status === "POSTED" || selectedTransfers.length > 0) && (
            <section className="space-y-2 border-t border-[var(--gs-border)] pt-3">
              <h3 className="text-xs font-bold uppercase text-[var(--brown)]">
                Cash P/L transfer (memo only)
              </h3>
              {selectedTransfers.map((transfer) => (
                <div
                  key={transfer.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--gs-border)] px-2 py-1 text-[11px]"
                >
                  <span className="font-mono">{shopDayKey(transfer.transferDate)}</span>
                  <span>{transfer.destinationAccount}</span>
                  <span className="font-mono">₹{transfer.amount}</span>
                  <span>{transfer.status}</span>
                  {transfer.status === "PENDING_APPROVAL" && isAdmin && !viewOnly && status === "POSTED" && (
                    <button
                      type="button"
                      className="font-semibold text-red-500"
                      onClick={() => {
                        setCancelTransferId(transfer.id);
                        setCancelTransferReason("");
                      }}
                    >
                      Cancel request
                    </button>
                  )}
                </div>
              ))}
              {!viewOnly && status === "POSTED" && !selectedTransfers.some((t) => t.status === "PENDING_APPROVAL") && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="Approved ₹ amount"
                    className={field}
                  />
                  <input
                    value={destinationAccount}
                    onChange={(e) => setDestinationAccount(e.target.value)}
                    placeholder="Destination account"
                    className={field}
                  />
                  <button
                    type="button"
                    className="rounded-xl border border-[var(--gs-border)] px-3 py-2 text-xs font-bold"
                    onClick={() =>
                      startTransition(async () => {
                        const result = await createRefinePLTransferAction({
                          refineId: editingId,
                          transferDate: shopCalendarDay(new Date()),
                          amount: transferAmount,
                          destinationAccount,
                          reference,
                          notes,
                        });
                        if (!result.success) setTransferError(result.error || "Failed");
                        else router.refresh();
                      })
                    }
                  >
                    Record memo
                  </button>
                </div>
              )}
              {transferError && <p className="text-sm text-red-600">{transferError}</p>}
              {cancelTransferId && (
                <div className="flex gap-2">
                  <input
                    value={cancelTransferReason}
                    onChange={(e) => setCancelTransferReason(e.target.value)}
                    placeholder="Reason"
                    className={field}
                  />
                  <button
                    type="button"
                    className="text-xs font-bold text-red-600"
                    onClick={() =>
                      startTransition(async () => {
                        const result = await cancelRefinePLTransferAction({
                          transferId: cancelTransferId,
                          reason: cancelTransferReason,
                        });
                        if (!result.success) setTransferError(result.error || "Cancel failed");
                        else {
                          setCancelTransferId("");
                          router.refresh();
                        }
                      })
                    }
                  >
                    Confirm
                  </button>
                </div>
              )}
            </section>
          )}
        </form>
      )}
    </div>
  );
}
