"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { saveRefineAction, createRefinePLTransferAction, cancelRefinePLTransferAction } from "@/lib/actions/refine-actions";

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

interface Suggestion {
  metalId: string;
  itemCode: string;
  itemName: string;
}
interface PurityOption { id: string; metalId: string; label: string; }
interface TransferRow { id: string; transferDate: string; amount: string; destinationAccount: string; status: "PENDING_APPROVAL" | "CANCELLED"; reference: string; cancelReason: string; }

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
  itemCode: string;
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
  plTransfers: TransferRow[];
}

export function RefinesClient({
  parties,
  metals,
  purities,
  suggestions,
  entries,
}: {
  parties: Party[];
  metals: MetalOption[];
  purities: PurityOption[];
  suggestions: Suggestion[];
  entries: RefineRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [voucherNumber, setVoucherNumber] = useState("");
  const [date, setDate] = useState("");
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const [counterpartyId, setCounterpartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [outWeight, setOutWeight] = useState("");
  const [outFine, setOutFine] = useState("");
  const [touch, setTouch] = useState("");
  const [inFine, setInFine] = useState("");
  const [actualTouch, setActualTouch] = useState("");
  const [actualFine, setActualFine] = useState("");
  const [loss, setLoss] = useState("");
  const [inputMetalId, setInputMetalId] = useState("");
  const [outputMetalId, setOutputMetalId] = useState("");
  const [inputPurityId, setInputPurityId] = useState("");
  const [outputPurityId, setOutputPurityId] = useState("");
  const [inputWeight, setInputWeight] = useState("");
  const [refiningCharge, setRefiningCharge] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedTransfers, setSelectedTransfers] = useState<TransferRow[]>([]);
  const [transferAmount, setTransferAmount] = useState("");
  const [destinationAccount, setDestinationAccount] = useState("");
  const [transferError, setTransferError] = useState("");
  const [cancelTransferId, setCancelTransferId] = useState("");
  const [cancelTransferReason, setCancelTransferReason] = useState("");

  const fineDifference = useMemo(() => {
    if (!outFine.trim() || !inFine.trim()) return null;
    try { return new Decimal(outFine).minus(inFine).toFixed(4); } catch { return null; }
  }, [outFine, inFine]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      const day = entry.date.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (!query) return true;
      return [entry.voucherNumber, entry.partyName, entry.contactNumber, entry.itemCode, entry.itemName, entry.metalName]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [entries, dateFrom, dateTo, search]);

  const itemChoices = suggestions.filter((row) => !row.metalId || row.metalId === metalId);

  function resetForm() {
    setLocked(false);
    setVoucherNumber(`RF-${Date.now().toString().slice(-6)}`);
    setDate(new Date().toISOString().slice(0, 10));
    setMetalId(metals[0]?.id || "");
    setCounterpartyId("");
    setPartyName("");
    setContactNumber("");
    setItemCode("");
    setItemName("");
    setOutWeight("");
    setOutFine("");
    setTouch("");
    setInFine("");
    setActualTouch("");
    setActualFine("");
    setLoss("");
    setInputMetalId(metals[0]?.id || ""); setOutputMetalId(metals[0]?.id || "");
    setInputPurityId(""); setOutputPurityId(""); setInputWeight(""); setRefiningCharge(""); setReference(""); setNotes("");
    setSelectedTransfers([]); setTransferAmount(""); setDestinationAccount(""); setTransferError("");
    setError("");
    setOpen(true);
  }

  function loadEntry(entry: RefineRow) {
    setLocked(true);
    setVoucherNumber(entry.voucherNumber);
    setDate(entry.date.slice(0, 10));
    setMetalId(entry.metalId);
    setCounterpartyId(entry.counterpartyId);
    setPartyName(entry.partyName);
    setContactNumber(entry.contactNumber);
    setItemCode(entry.itemCode);
    setItemName(entry.itemName);
    setOutWeight(entry.outWeight);
    setOutFine(entry.outFine);
    setTouch(entry.touch);
    setInFine(entry.inFine);
    setActualTouch(entry.actualTouch);
    setActualFine(entry.actualFine);
    setLoss(entry.loss);
    setInputMetalId(entry.inputMetalId); setOutputMetalId(entry.outputMetalId); setInputPurityId(entry.inputPurityId); setOutputPurityId(entry.outputPurityId);
    setInputWeight(entry.inputWeight); setRefiningCharge(entry.refiningCharge); setReference(entry.reference); setNotes(entry.notes); setSelectedTransfers(entry.plTransfers);
    setTransferAmount(""); setDestinationAccount(""); setTransferError("");
    setError("");
    setOpen(true);
  }

  function save() {
    startTransition(async () => {
      const result = await saveRefineAction({
        voucherNumber,
        date,
        metalId,
        inputMetalId: inputMetalId || undefined, outputMetalId: outputMetalId || undefined, inputPurityId: inputPurityId || undefined, outputPurityId: outputPurityId || undefined,
        counterpartyId: counterpartyId || undefined,
        partyName,
        contactNumber,
        itemCode,
        itemName,
        outWeight,
        outFine,
        touch,
        inFine,
        actualTouch,
        actualFine,
        loss,
        inputWeight, refiningCharge, reference, notes,
      });
      if (!result.success) {
        setError(result.error || "Save failed");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function requestPLTransfer() {
    if (!locked || !selectedTransfers) return;
    const refine = entries.find((entry) => entry.voucherNumber === voucherNumber);
    if (!refine) return;
    startTransition(async () => {
      const result = await createRefinePLTransferAction({ refineId: refine.id, transferDate: new Date().toISOString().slice(0, 10), amount: transferAmount, destinationAccount, reference, notes });
      if (!result.success) { setTransferError(result.error || "P/L transfer request failed"); return; }
      router.refresh();
    });
  }

  const inputClass = "w-full px-3 py-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm";
  const labelClass = "block mb-1 text-[11px] font-semibold text-[var(--text-secondary)]";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 flex-1">
          <label><span className={labelClass}>Date from</span>
            <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className={inputClass} />
          </label>
          <label><span className={labelClass}>Date to</span>
            <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className={inputClass} />
          </label>
          <label className="sm:col-span-2"><span className={labelClass}>Search</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Party, item, voucher" className={inputClass} />
          </label>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { setDateFrom(""); setDateTo(""); setSearch(""); }} className="px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--border-primary)]">
            View all
          </button>
          <button type="button" onClick={resetForm} className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#4D2D20] text-white">
            New
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[var(--border-primary)]">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase text-[var(--text-muted)] border-b border-[var(--border-primary)]">
            <tr>
              <th className="py-2 px-3">Date</th>
              <th className="py-2 px-3">Voucher</th>
              <th className="py-2 px-3">Party</th>
              <th className="py-2 px-3">Metal</th>
              <th className="py-2 px-3">Item</th>
              <th className="py-2 px-3 text-right">Out weight</th>
              <th className="py-2 px-3 text-right">Out fine</th>
              <th className="py-2 px-3 text-right">In fine</th>
              <th className="py-2 px-3 text-right">Loss</th>
              <th className="py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((entry) => (
              <tr key={entry.id} className="border-b border-[var(--border-primary)]">
                <td className="py-2 px-3">{entry.date.slice(0, 10)}</td>
                <td className="py-2 px-3 font-mono">{entry.voucherNumber}</td>
                <td className="py-2 px-3">{entry.partyName}</td>
                <td className="py-2 px-3" style={{ color: entry.metalCode === "SILVER" ? "#9CA3AF" : "#C59A58" }}>{entry.metalName}</td>
                <td className="py-2 px-3">{entry.itemName || entry.itemCode || "—"}</td>
                <td className="py-2 px-3 text-right font-mono">{entry.outWeight}</td>
                <td className="py-2 px-3 text-right font-mono">{entry.outFine}</td>
                <td className="py-2 px-3 text-right font-mono">{entry.inFine}</td>
                <td className="py-2 px-3 text-right font-mono">{entry.loss || "—"}</td>
                <td className="py-2 px-3 text-right">
                  <button type="button" className="font-semibold text-[#C59A58]" onClick={() => loadEntry(entry)}>Open</button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan={10} className="py-6 px-3 text-center text-[var(--text-muted)]">No refining records in this view.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <form
          className="rounded-2xl border border-[var(--border-primary)] p-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked) save();
          }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{locked ? voucherNumber : "New Refine"}</h2>
            <button type="button" onClick={() => setOpen(false)} className="text-xs font-semibold text-[var(--text-muted)]">Close</button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="space-y-3">
              <h3 className="text-sm font-bold">Transaction details</h3>
              <div>
                <span className={labelClass}>Metal type</span>
                <div className="flex gap-2">
                  {metals.map((metal) => (
                    <button
                      key={metal.id}
                      type="button"
                      disabled={locked}
                      onClick={() => setMetalId(metal.id)}
                      className="px-3 py-2 rounded-xl text-xs font-bold border"
                      style={{
                        borderColor: metalId === metal.id ? (metal.code === "SILVER" ? "#9CA3AF" : "#C59A58") : "var(--border-primary)",
                        color: metal.code === "SILVER" ? "#9CA3AF" : "#C59A58",
                      }}
                    >
                      {metal.name}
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
              <label><span className={labelClass}>Party name</span>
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
              <label><span className={labelClass}>Party name as stored</span>
                <input required disabled={locked} value={partyName} onChange={(event) => setPartyName(event.target.value)} className={inputClass} />
              </label>
              <label><span className={labelClass}>Contact number</span>
                <input disabled={locked} value={contactNumber} onChange={(event) => setContactNumber(event.target.value)} className={inputClass} />
              </label>
              <label><span className={labelClass}>Reference</span>
                <input disabled={locked} value={reference} onChange={(event) => setReference(event.target.value)} className={inputClass} />
              </label>
              <label><span className={labelClass}>Notes</span>
                <textarea disabled={locked} value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} />
              </label>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-bold">Item details</h3>
              <label><span className={labelClass}>Known item</span>
                <select
                  disabled={locked}
                  value=""
                  onChange={(event) => {
                    const [code, name] = event.target.value.split("||");
                    setItemCode(code || "");
                    setItemName(name || "");
                  }}
                  className={inputClass}
                >
                  <option value="">Type a code and name, or choose a known item...</option>
                  {itemChoices.map((row, index) => (
                    <option key={`${row.itemCode}-${row.itemName}-${index}`} value={`${row.itemCode}||${row.itemName}`}>
                      {[row.itemCode, row.itemName].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label><span className={labelClass}>Item code</span>
                  <input disabled={locked} value={itemCode} onChange={(event) => setItemCode(event.target.value)} className={inputClass} />
                </label>
                <label><span className={labelClass}>Item name</span>
                  <input disabled={locked} value={itemName} onChange={(event) => setItemName(event.target.value)} className={inputClass} />
                </label>
              </div>

              <h3 className="text-sm font-bold pt-2">Refining details</h3>
              <div className="grid grid-cols-2 gap-2">
                <SelectField label="Input metal" value={inputMetalId} setValue={setInputMetalId} disabled={locked} options={metals.map((metal) => [metal.id, metal.name])} inputClass={inputClass} labelClass={labelClass} />
                <SelectField label="Input purity" value={inputPurityId} setValue={setInputPurityId} disabled={locked} options={purities.filter((purity) => purity.metalId === (inputMetalId || metalId)).map((purity) => [purity.id, purity.label])} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Input weight" value={inputWeight} setValue={setInputWeight} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Input fine (stored as In fine)" value={inFine} setValue={setInFine} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <SelectField label="Output metal" value={outputMetalId} setValue={setOutputMetalId} disabled={locked} options={metals.map((metal) => [metal.id, metal.name])} inputClass={inputClass} labelClass={labelClass} />
                <SelectField label="Output purity" value={outputPurityId} setValue={setOutputPurityId} disabled={locked} options={purities.filter((purity) => purity.metalId === (outputMetalId || metalId)).map((purity) => [purity.id, purity.label])} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Output weight (stored as Out weight)" value={outWeight} setValue={setOutWeight} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Output fine (stored as Out fine)" value={outFine} setValue={setOutFine} locked={locked} inputClass={inputClass} labelClass={labelClass} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Touch" value={touch} setValue={setTouch} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Actual touch" value={actualTouch} setValue={setActualTouch} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Actual fine" value={actualFine} setValue={setActualFine} locked={locked} inputClass={inputClass} labelClass={labelClass} />
                <Field label="Refining charge" value={refiningCharge} setValue={setRefiningCharge} locked={locked} inputClass={inputClass} labelClass={labelClass} />
              </div>
              <section className="rounded-xl border border-[var(--border-primary)] p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Approval preview — not posted</p>
                <p className="font-mono text-sm">Raw fine difference (Out Fine − In Fine): {fineDifference == null ? "—" : `${fineDifference} g`}</p>
                <p className="text-[11px] text-[var(--text-secondary)]">This is a raw entered-value comparison only. Actual touch, actual fine, loss, charges, valuation, P/L, stock, outstanding, cash and bank remain uncalculated pending client approval.</p>
              </section>
              <div className="rounded-xl border border-[#C59A58]/50 p-3">
                <label><span className={labelClass}>Loss</span>
                  <input disabled={locked} value={loss} onChange={(event) => setLoss(event.target.value)} placeholder="Enter only if known" className={inputClass} />
                </label>
                <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                  {loss.trim() ? `Stored loss: ${loss}` : "Not calculated. No refining loss formula is established."}
                </p>
              </div>
            </section>
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}
          {!locked && (
            <div className="flex justify-end">
              <button type="submit" disabled={pending} className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#4D2D20] text-white">Save</button>
            </div>
          )}
          {locked && (
            <section className="border-t border-[var(--border-primary)] pt-4 space-y-3">
              <div><h3 className="text-sm font-bold">P/L transfer history — non-posting</h3><p className="text-[11px] text-[var(--text-secondary)]">Bullion has no separate operational account ledger. These requests retain the approved amount and destination, but do not post funds or calculate P/L.</p></div>
              {selectedTransfers.map((transfer) => <div key={transfer.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-primary)] p-2 text-xs"><span className="font-mono">{transfer.transferDate.slice(0, 10)}</span><span>{transfer.destinationAccount}</span><span className="font-mono">₹{transfer.amount}</span><span>{transfer.status}</span>{transfer.status === "PENDING_APPROVAL" && <button type="button" className="font-semibold text-red-400" onClick={() => { setCancelTransferId(transfer.id); setCancelTransferReason(""); }}>Cancel request</button>}</div>)}
              {selectedTransfers.length === 0 && <p className="text-xs text-[var(--text-muted)]">No P/L transfer request recorded.</p>}
              {!selectedTransfers.some((transfer) => transfer.status === "PENDING_APPROVAL") && <div className="grid grid-cols-1 sm:grid-cols-3 gap-2"><Field label="Client-approved P/L amount" value={transferAmount} setValue={setTransferAmount} locked={false} inputClass={inputClass} labelClass={labelClass} /><Field label="Destination account" value={destinationAccount} setValue={setDestinationAccount} locked={false} inputClass={inputClass} labelClass={labelClass} /><div className="flex items-end"><button type="button" disabled={pending} onClick={requestPLTransfer} className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-[var(--border-primary)]">Record non-posting request</button></div></div>}
              {transferError && <p className="text-sm text-red-400">{transferError}</p>}
              {cancelTransferId && <div className="flex flex-wrap gap-2"><input value={cancelTransferReason} onChange={(event) => setCancelTransferReason(event.target.value)} placeholder="Cancellation reason" className={inputClass} /><button type="button" className="px-3 py-2 text-xs font-bold text-red-400" onClick={() => startTransition(async () => { const result = await cancelRefinePLTransferAction({ transferId: cancelTransferId, reason: cancelTransferReason }); if (!result.success) setTransferError(result.error || "Cancel failed"); else { setCancelTransferId(""); router.refresh(); } })}>Confirm cancellation</button></div>}
            </section>
          )}
        </form>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  setValue,
  locked,
  inputClass,
  labelClass,
}: {
  label: string;
  value: string;
  setValue: (value: string) => void;
  locked: boolean;
  inputClass: string;
  labelClass: string;
}) {
  return (
    <label><span className={labelClass}>{label}</span>
      <input disabled={locked} value={value} onChange={(event) => setValue(event.target.value)} className={inputClass} />
    </label>
  );
}

function SelectField({ label, value, setValue, disabled, options, inputClass, labelClass }: { label: string; value: string; setValue: (value: string) => void; disabled: boolean; options: string[][]; inputClass: string; labelClass: string }) {
  return <label><span className={labelClass}>{label}</span><select disabled={disabled} value={value} onChange={(event) => setValue(event.target.value)} className={inputClass}><option value="">Not selected</option>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
}
