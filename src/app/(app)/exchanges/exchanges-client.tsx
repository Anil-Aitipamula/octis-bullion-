"use client";

import { useMemo, useState, useTransition } from "react";
import Decimal from "decimal.js";
import { formatCurrency, formatGrams } from "@/lib/utils/helpers";
import { getPartyDualBalanceAction } from "@/lib/actions/settlement-actions";
import {
  saveExchangeAction,
  postExchangeAction,
  deleteExchangeDraftAction,
  cancelExchangeAction,
} from "@/lib/actions/exchange-actions";
import { useRouter } from "next/navigation";

type Mode = "EXCHANGE" | "PURCHASE" | "SELL";

interface Party {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
}

interface PurityOption {
  id: string;
  label: string;
  fineness: string;
}

interface MetalOption {
  id: string;
  name: string;
  code: string;
  purities: PurityOption[];
}

interface ItemRow {
  itemCode: string;
  itemName: string;
  metalId: string;
  purityId: string;
  grossWeight: string;
  touch: string;
  point: string;
  actualTouch: string;
  fineWeight: string;
  applicableRate: string;
  metalValue: string;
}

interface ExchangeRow {
  id: string;
  voucherNumber: string;
  date: string;
  metalId: string;
  metalName: string;
  metalCode: string;
  purityId: string;
  purityLabel: string;
  counterpartyId: string;
  partyName: string;
  contactNumber: string;
  ledgerAction: string;
  mode: Mode;
  makingType: string;
  makingAmount: string;
  grossWeight: string;
  fineWeight: string;
  purchaseRate: string;
  purchaseDiscount: string;
  purchaseReceipt: string;
  sellRate: string;
  sellDiscount: string;
  sellCharges: string;
  sellReceipt: string;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  cancelReason: string;
  items: ItemRow[];
}

const emptyItem = (): ItemRow => ({
  itemCode: "",
  itemName: "",
  metalId: "",
  purityId: "",
  grossWeight: "",
  touch: "",
  point: "",
  actualTouch: "",
  fineWeight: "",
  applicableRate: "",
  metalValue: "",
});

function sumField(rows: ItemRow[], field: "grossWeight" | "fineWeight") {
  return rows.reduce((sum, row) => {
    if (!row[field].trim()) return sum;
    const value = Number(row[field]);
    if (!Number.isFinite(value)) return sum;
    return sum.plus(value);
  }, new Decimal(0));
}

export function ExchangesClient({
  role,
  parties,
  metals,
  entries,
}: {
  role: string;
  parties: Party[];
  metals: MetalOption[];
  entries: ExchangeRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "POSTED" | "CANCELLED" | "">("");
  const [voucherNumber, setVoucherNumber] = useState("");
  const [date, setDate] = useState("");
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const [purityId, setPurityId] = useState("");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [ledgerAction, setLedgerAction] = useState("");
  const [mode, setMode] = useState<Mode>("EXCHANGE");
  const [makingType, setMakingType] = useState("");
  const [makingAmount, setMakingAmount] = useState("");
  const [items, setItems] = useState<ItemRow[]>([]);
  const [draft, setDraft] = useState<ItemRow>(emptyItem());
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [purchaseRate, setPurchaseRate] = useState("");
  const [purchaseDiscount, setPurchaseDiscount] = useState("");
  const [purchaseReceipt, setPurchaseReceipt] = useState("");
  const [sellRate, setSellRate] = useState("");
  const [sellDiscount, setSellDiscount] = useState("");
  const [sellCharges, setSellCharges] = useState("");
  const [sellReceipt, setSellReceipt] = useState("");
  const [position, setPosition] = useState<{ gold: string; silver: string; cash: string } | null>(null);
  const [cancelId, setCancelId] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const metal = metals.find((row) => row.id === metalId);
  const purities = metal?.purities || [];
  const locked = status === "POSTED" || status === "CANCELLED";
  const grossTotal = useMemo(() => sumField(items, "grossWeight"), [items]);
  const fineTotal = useMemo(() => sumField(items, "fineWeight"), [items]);
  const fineEntered = items.some((row) => row.fineWeight.trim() !== "");
  const previewRows = items.length > 0 ? items : (draft.grossWeight.trim() ? [draft] : []);
  const valuationPreview = useMemo(() => previewRows.reduce((result, row) => {
    const rate = new Decimal(row.applicableRate || 0);
    result.gross = result.gross.plus(new Decimal(row.grossWeight || 0).times(rate));
    if (row.fineWeight.trim()) result.fine = result.fine.plus(new Decimal(row.fineWeight).times(rate));
    return result;
  }, { gross: new Decimal(0), fine: new Decimal(0) }), [previewRows]);

  function resetForm() {
    const today = new Date().toISOString().slice(0, 10);
    setEditingId("");
    setStatus("");
    setVoucherNumber(`EX-${Date.now().toString().slice(-6)}`);
    setDate(today);
    setMetalId(metals[0]?.id || "");
    setPurityId("");
    setCounterpartyId("");
    setPartyName("");
    setContactNumber("");
    setLedgerAction("");
    setMode("EXCHANGE");
    setMakingType("");
    setMakingAmount("");
    setItems([]);
    setDraft(emptyItem());
    setEditIndex(null);
    setPurchaseRate("");
    setPurchaseDiscount("");
    setPurchaseReceipt("");
    setSellRate("");
    setSellDiscount("");
    setSellCharges("");
    setSellReceipt("");
    setPosition(null);
    setError("");
    setOpen(true);
  }

  function loadEntry(entry: ExchangeRow) {
    setEditingId(entry.id);
    setStatus(entry.status);
    setVoucherNumber(entry.voucherNumber);
    setDate(entry.date.slice(0, 10));
    setMetalId(entry.metalId);
    setPurityId(entry.purityId);
    setCounterpartyId(entry.counterpartyId);
    setPartyName(entry.partyName);
    setContactNumber(entry.contactNumber);
    setLedgerAction(entry.ledgerAction);
    setMode(entry.mode);
    setMakingType(entry.makingType);
    setMakingAmount(entry.makingAmount);
    setItems(entry.items);
    setDraft(emptyItem());
    setEditIndex(null);
    setPurchaseRate(entry.purchaseRate);
    setPurchaseDiscount(entry.purchaseDiscount);
    setPurchaseReceipt(entry.purchaseReceipt);
    setSellRate(entry.sellRate);
    setSellDiscount(entry.sellDiscount);
    setSellCharges(entry.sellCharges);
    setSellReceipt(entry.sellReceipt);
    setError("");
    setOpen(true);
    if (entry.counterpartyId) void loadBalance(entry.counterpartyId);
  }

  async function loadBalance(partyId: string) {
    const res = await getPartyDualBalanceAction(partyId);
    if (!res.success || !res.data) {
      setPosition(null);
      return;
    }
    const balances = res.data.metalBalances || [];
    const sumFor = (code: string) =>
      balances
        .filter((row) => String(row.metalCode || "").toUpperCase() === code)
        .reduce((sum, row) => sum.plus(row.netWeightGrams || 0), new Decimal(0));
    setPosition({
      gold: sumFor("GOLD").toFixed(4),
      silver: sumFor("SILVER").toFixed(4),
      cash: new Decimal(res.data.cashOutstanding?.netOutstanding || 0).toFixed(2),
    });
  }

  function addOrUpdateItem() {
    if (!draft.grossWeight.trim() || Number(draft.grossWeight) <= 0) {
      setError("Gross weight must be positive.");
      return;
    }
    setError("");
    setItems((current) => {
      if (editIndex == null) return [...current, draft];
      return current.map((row, index) => (index === editIndex ? draft : row));
    });
    setDraft(emptyItem());
    setEditIndex(null);
  }

  function payload(rows: ItemRow[]) {
    return {
      id: editingId || undefined,
      voucherNumber,
      date,
      metalId,
      purityId: purityId || undefined,
      counterpartyId: counterpartyId || undefined,
      partyName,
      contactNumber,
      ledgerAction,
      mode,
      makingType,
      makingAmount,
      purchaseRate,
      purchaseDiscount,
      purchaseReceipt,
      sellRate,
      sellDiscount,
      sellCharges,
      sellReceipt,
      items: rows.map((row) => ({
        itemCode: row.itemCode,
        itemName: row.itemName,
        metalId: row.metalId || metalId,
        purityId: row.purityId || purityId,
        grossWeight: row.grossWeight,
        touch: row.touch,
        point: row.point,
        actualTouch: row.actualTouch,
        fineWeight: row.fineWeight,
        applicableRate: row.applicableRate,
        metalValue: row.metalValue,
      })),
    };
  }

  function save(postAfter: boolean) {
    const rows = items.length > 0 ? items : (draft.grossWeight.trim() ? [draft] : []);
    if (rows.length === 0) {
      setError("Add at least one item.");
      return;
    }
    startTransition(async () => {
      const saved = await saveExchangeAction(payload(rows));
      if (!saved.success || !saved.data) {
        setError(saved.error || "Save failed");
        return;
      }
      if (!postAfter) {
        setOpen(false);
        router.refresh();
        return;
      }
      const posted = await postExchangeAction(saved.data.id);
      if (!posted.success) {
        setError(posted.error || "Saved as draft, but posting failed");
        router.refresh();
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  const inputClass = "w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm";
  const labelClass = "block mb-1 text-[11px] font-semibold text-[var(--text-secondary)]";

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={resetForm} className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#4D2D20] text-white">
          New
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[var(--border-primary)]">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase text-[var(--text-muted)] border-b border-[var(--border-primary)]">
            <tr>
              <th className="py-2 px-3">Date</th>
              <th className="py-2 px-3">Voucher</th>
              <th className="py-2 px-3">Party</th>
              <th className="py-2 px-3">Metal</th>
              <th className="py-2 px-3">Mode</th>
              <th className="py-2 px-3 text-right">Gross</th>
              <th className="py-2 px-3 text-right">Fine</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {entries.filter((entry) => entry.status !== "CANCELLED").map((entry) => (
              <tr key={entry.id} className="border-b border-[var(--border-primary)]">
                <td className="py-2 px-3">{entry.date.slice(0, 10)}</td>
                <td className="py-2 px-3 font-mono">{entry.voucherNumber}</td>
                <td className="py-2 px-3">{entry.partyName}</td>
                <td className="py-2 px-3" style={{ color: entry.metalCode === "SILVER" ? "#9CA3AF" : "#C59A58" }}>{entry.metalName}</td>
                <td className="py-2 px-3">{entry.mode}</td>
                <td className="py-2 px-3 text-right font-mono">{formatGrams(entry.grossWeight)}</td>
                <td className="py-2 px-3 text-right font-mono">{entry.fineWeight ? formatGrams(entry.fineWeight) : "—"}</td>
                <td className="py-2 px-3">{entry.status}</td>
                <td className="py-2 px-3 text-right space-x-2">
                  <button type="button" className="font-semibold text-[#C59A58]" onClick={() => loadEntry(entry)}>Open</button>
                  {entry.status === "DRAFT" && (
                    <button type="button" className="font-semibold" onClick={() => startTransition(async () => {
                      const result = await postExchangeAction(entry.id);
                      if (!result.success) setError(result.error || "Post failed");
                      router.refresh();
                    })}>Post</button>
                  )}
                  {entry.status === "DRAFT" && (
                    <button type="button" className="font-semibold text-red-400" onClick={() => startTransition(async () => {
                      const result = await deleteExchangeDraftAction(entry.id);
                      if (!result.success) setError(result.error || "Delete failed");
                      router.refresh();
                    })}>Delete</button>
                  )}
                  {entry.status === "POSTED" && role === "ADMIN" && (
                    <button type="button" className="font-semibold text-red-400" onClick={() => { setCancelId(entry.id); setCancelReason(""); }}>Delete</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && !open && <p className="text-sm text-red-400">{error}</p>}

      {open && (
        <form
          className="rounded-2xl border border-[var(--border-primary)] p-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked) save(false);
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold">{editingId ? voucherNumber : "New Exchange"}</h2>
            <button type="button" onClick={() => setOpen(false)} className="text-xs font-semibold text-[var(--text-muted)]">Close</button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Balance label="Gold JAMA" value={position ? formatGrams(position.gold) : "—"} />
            <Balance label="Silver JAMA" value={position ? formatGrams(position.silver) : "—"} />
            <Balance label="Cash JAMA" value={position ? formatCurrency(position.cash) : "—"} />
            <div className="rounded-lg border border-[var(--border-primary)] p-2">
              <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Bank JAMA</p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Not available. Payments are one rupee balance and are not split by bank.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)] gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <span className={labelClass}>Type</span>
                  <div className="flex gap-2">
                    {metals.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        disabled={locked}
                        onClick={() => { setMetalId(option.id); setPurityId(""); }}
                        className="px-3 py-2 rounded-xl text-xs font-bold border"
                        style={{
                          borderColor: metalId === option.id ? (option.code === "SILVER" ? "#9CA3AF" : "#C59A58") : "var(--border-primary)",
                          color: option.code === "SILVER" ? "#9CA3AF" : "#C59A58",
                        }}
                      >
                        {option.name}
                      </button>
                    ))}
                  </div>
                </div>
                <label><span className={labelClass}>Date</span>
                  <input type="date" required disabled={locked} value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} />
                </label>
                <label><span className={labelClass}>Voucher</span>
                  <input required disabled={locked} value={voucherNumber} onChange={(event) => setVoucherNumber(event.target.value)} className={inputClass} />
                </label>
                <label className="md:col-span-2"><span className={labelClass}>Party name</span>
                  <select
                    disabled={locked}
                    value={counterpartyId}
                    onChange={(event) => {
                      const id = event.target.value;
                      setCounterpartyId(id);
                      const party = parties.find((row) => row.id === id);
                      if (party) {
                        setPartyName(party.name);
                        setContactNumber(party.phone || "");
                        void loadBalance(id);
                      }
                    }}
                    className={inputClass}
                  >
                    <option value="">Select a party...</option>
                    {parties.map((party) => (
                      <option key={party.id} value={party.id}>{party.serialNumber ? `${party.serialNumber} · ` : ""}{party.name}</option>
                    ))}
                  </select>
                </label>
                <label><span className={labelClass}>Contact number</span>
                  <input disabled={locked} value={contactNumber} onChange={(event) => setContactNumber(event.target.value)} className={inputClass} />
                </label>
                <label className="md:col-span-2"><span className={labelClass}>Party name as stored</span>
                  <input required disabled={locked} value={partyName} onChange={(event) => setPartyName(event.target.value)} className={inputClass} />
                </label>
                <label><span className={labelClass}>Ledger action</span>
                  <input disabled={locked} value={ledgerAction} onChange={(event) => setLedgerAction(event.target.value)} placeholder="Stored as entered" className={inputClass} />
                </label>
                <label className="md:col-span-3"><span className={labelClass}>Purity for stock posting</span>
                  <select disabled={locked} value={purityId} onChange={(event) => setPurityId(event.target.value)} className={inputClass}>
                    <option value="">Not selected</option>
                    {purities.map((purity) => (
                      <option key={purity.id} value={purity.id}>{purity.label} ({purity.fineness})</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
                <h3 className="text-sm font-bold">Item entry</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <label><span className={labelClass}>Item metal</span>
                    <select disabled={locked} value={draft.metalId || metalId} onChange={(event) => setDraft({ ...draft, metalId: event.target.value, purityId: "" })} className={inputClass}>
                      {metals.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                    </select>
                  </label>
                  <label><span className={labelClass}>Item purity</span>
                    <select disabled={locked} value={draft.purityId || purityId} onChange={(event) => setDraft({ ...draft, purityId: event.target.value })} className={inputClass}>
                      <option value="">Not selected</option>
                      {(metals.find((option) => option.id === (draft.metalId || metalId))?.purities || []).map((purity) => <option key={purity.id} value={purity.id}>{purity.label}</option>)}
                    </select>
                  </label>
                  {([
                    ["itemCode", "Item code"],
                    ["itemName", "Item name"],
                    ["grossWeight", "Gross weight"],
                    ["touch", "Touch"],
                    ["point", "Point"],
                    ["actualTouch", "Actual touch"],
                    ["fineWeight", "Fine weight"],
                    ["applicableRate", "Applicable rate"],
                  ] as const).map(([key, label]) => (
                    <label key={key}><span className={labelClass}>{label}</span>
                      <input disabled={locked} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className={inputClass} />
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">Actual touch and fine weight are stored as entered. They are not calculated from touch or point. Rate is stored per item.</p>
                {!locked && (
                  <button type="button" onClick={addOrUpdateItem} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-[var(--border-primary)]">
                    {editIndex == null ? "Add item" : "Update item"}
                  </button>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="uppercase text-[var(--text-muted)]">
                      <tr>
                        <th className="py-1 pr-2">Code</th>
                        <th className="py-1 pr-2">Name</th>
                        <th className="py-1 pr-2">Metal / purity</th>
                        <th className="py-1 pr-2 text-right">Gross</th>
                        <th className="py-1 pr-2 text-right">Touch</th>
                        <th className="py-1 pr-2 text-right">Point</th>
                        <th className="py-1 pr-2 text-right">Actual</th>
                        <th className="py-1 pr-2 text-right">Fine</th>
                        <th className="py-1 pr-2 text-right">Rate</th>
                        <th className="py-1 pr-2 text-right">Value preview</th>
                        <th className="py-1"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((row, index) => (
                        <tr key={`${row.itemCode}-${index}`} className="border-t border-[var(--border-primary)]">
                          <td className="py-1 pr-2">{row.itemCode || "—"}</td>
                          <td className="py-1 pr-2">{row.itemName || "—"}</td>
                          <td className="py-1 pr-2">{metals.find((option) => option.id === (row.metalId || metalId))?.name || "—"} / {(metals.find((option) => option.id === (row.metalId || metalId))?.purities || []).find((purity) => purity.id === (row.purityId || purityId))?.label || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.grossWeight}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.touch || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.point || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.actualTouch || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.fineWeight || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">{row.applicableRate || "—"}</td>
                          <td className="py-1 pr-2 text-right font-mono">
                            {row.applicableRate && row.grossWeight
                              ? `${formatCurrency(new Decimal(row.grossWeight).times(row.applicableRate).toFixed(2))}${row.fineWeight ? ` / ${formatCurrency(new Decimal(row.fineWeight).times(row.applicableRate).toFixed(2))}` : "—"}`
                              : "—"}
                          </td>
                          <td className="py-1 text-right">
                            {!locked && (
                              <>
                                <button type="button" className="mr-2 font-semibold" onClick={() => { setDraft(row); setEditIndex(index); }}>Edit</button>
                                <button type="button" className="font-semibold text-red-400" onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex gap-6 text-xs">
                  <span>Total weight <strong className="font-mono">{grossTotal.toFixed(4)} g</strong></span>
                  <span>Total fine weight <strong className="font-mono">{fineEntered ? `${fineTotal.toFixed(4)} g` : "—"}</strong></span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label><span className={labelClass}>Making type</span>
                    <input disabled={locked} value={makingType} onChange={(event) => setMakingType(event.target.value)} placeholder="Stored as entered" className={inputClass} />
                  </label>
                  <label><span className={labelClass}>Making amount</span>
                    <input disabled={locked} value={makingAmount} onChange={(event) => setMakingAmount(event.target.value)} className={inputClass} />
                  </label>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex gap-2">
                {(["EXCHANGE", "PURCHASE", "SELL"] as Mode[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    disabled={locked}
                    onClick={() => setMode(option)}
                    className="flex-1 py-2 rounded-xl text-xs font-bold border"
                    style={{
                      borderColor: mode === option ? "#C59A58" : "var(--border-primary)",
                      background: mode === option ? "rgba(197,154,88,0.12)" : "transparent",
                    }}
                  >
                    {option === "EXCHANGE" ? "Exchange" : option === "PURCHASE" ? "Purchase" : "Sell"}
                  </button>
                ))}
              </div>

              <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2">
                <h3 className="text-sm font-bold">Approval preview — not posted</h3>
                <p className="text-[11px] text-[var(--text-muted)]">Actual touch / fine weight are stored inputs. Formula approval is pending.</p>
                <p className="font-mono text-xs">Gross × item rate: {formatCurrency(valuationPreview.gross.toFixed(2))}</p>
                <p className="font-mono text-xs">Fine × item rate: {fineEntered ? formatCurrency(valuationPreview.fine.toFixed(2)) : "—"}</p>
                <p className="text-[11px] text-[var(--text-secondary)]">Posting uses the fine weight you entered, not gross weight. Actual touch is not calculated. A cash receipt or payment on this voucher is posted as cash and changes party outstanding. Making, discount, and charges stay on the voucher.</p>
              </section>

              {mode === "PURCHASE" && (
                <CalcPanel
                  title="Purchase"
                  resultLabel="JAMA"
                  locked={locked}
                  inputClass={inputClass}
                  labelClass={labelClass}
                  fine={fineEntered ? `${fineTotal.toFixed(4)} g` : "—"}
                  fields={[
                    ["Rate", purchaseRate, setPurchaseRate],
                    ["Discount", purchaseDiscount, setPurchaseDiscount],
                    ["Receipt", purchaseReceipt, setPurchaseReceipt],
                  ]}
                />
              )}
              {mode === "SELL" && (
                <CalcPanel
                  title="Sell"
                  resultLabel="BAKI"
                  locked={locked}
                  inputClass={inputClass}
                  labelClass={labelClass}
                  fine={fineEntered ? `${fineTotal.toFixed(4)} g` : "—"}
                  fields={[
                    ["Rate", sellRate, setSellRate],
                    ["Discount", sellDiscount, setSellDiscount],
                    ["Charges", sellCharges, setSellCharges],
                    ["Receipt", sellReceipt, setSellReceipt],
                  ]}
                />
              )}
              {mode === "EXCHANGE" && (
                <p className="text-[11px] text-[var(--text-muted)]">Exchange mode records the items and does not move vault stock.</p>
              )}
              {mode !== "EXCHANGE" && (
                <p className="text-[11px] text-[var(--text-muted)]">Posting moves gross grams per item into its selected purity (legacy rows use the voucher purity). A purity is required before post.</p>
              )}
            </div>
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2 justify-end">
            {!locked && (
              <>
                <button type="submit" disabled={pending} className="px-4 py-2 rounded-xl text-sm font-semibold border border-[var(--border-primary)]">Save</button>
                <button type="button" disabled={pending} onClick={() => save(true)} className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#4D2D20] text-white">Save & Post</button>
              </>
            )}
            {status === "DRAFT" && editingId && (
              <button type="button" className="px-4 py-2 rounded-xl text-sm font-semibold text-red-400" onClick={() => startTransition(async () => {
                const result = await deleteExchangeDraftAction(editingId);
                if (!result.success) setError(result.error || "Delete failed");
                else { setOpen(false); router.refresh(); }
              })}>Delete</button>
            )}
            {status === "POSTED" && role === "ADMIN" && (
              <button type="button" className="px-4 py-2 rounded-xl text-sm font-semibold text-red-400" onClick={() => { setCancelId(editingId); setCancelReason(""); }}>Delete</button>
            )}
          </div>
        </form>
      )}

      {cancelId && (
        <div className="rounded-xl border border-[var(--border-primary)] p-4 space-y-2">
          <p className="text-sm font-bold">Cancel posted exchange</p>
          <textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} className={inputClass} placeholder="Reason" />
          <div className="flex gap-2">
            <button type="button" className="text-xs" onClick={() => setCancelId("")}>Close</button>
            <button type="button" className="text-xs font-bold text-red-400" onClick={() => startTransition(async () => {
              const result = await cancelExchangeAction({ id: cancelId, reason: cancelReason });
              if (!result.success) setError(result.error || "Cancel failed");
              else { setCancelId(""); setOpen(false); router.refresh(); }
            })}>Confirm cancellation</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Balance({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-primary)] p-2">
      <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">{label}</p>
      <p className="mt-1 font-mono font-bold">{value}</p>
    </div>
  );
}

function CalcPanel({
  title,
  resultLabel,
  fine,
  fields,
  locked,
  inputClass,
  labelClass,
}: {
  title: string;
  resultLabel: "JAMA" | "BAKI";
  fine: string;
  fields: [string, string, (value: string) => void][];
  locked: boolean;
  inputClass: string;
  labelClass: string;
}) {
  return (
    <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-2" style={{ background: title === "Sell" ? "rgba(156,163,175,0.06)" : "rgba(197,154,88,0.06)" }}>
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="text-[11px] text-[var(--text-muted)]">Fine weight</p>
      <p className="font-mono font-bold">{fine}</p>
      {fields.map(([label, value, setValue]) => (
        <label key={label}><span className={labelClass}>{label}</span>
          <input disabled={locked} value={value} onChange={(event) => setValue(event.target.value)} className={inputClass} />
        </label>
      ))}
      <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">{resultLabel}</p>
      <p className="text-[11px] text-[var(--text-secondary)]">Not calculated. No formula for this amount is established in the application.</p>
    </section>
  );
}
