"use client";

import { useEffect, useState } from "react";
import { createSaleDraftAction } from "@/backend/actions/sale-actions";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { ItemNameField } from "@/frontend/components/ui/item-name-field";
import type { ItemNameOption } from "@/shared/utils/item-name";
import {
  PartyCustomerSelectRow,
  type PartyOption,
} from "@/frontend/components/parties/party-customer-select-row";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";

export function CounterForm({
  customers,
  parties,
  metals,
  initialItemNames = [],
}: {
  customers: PartyOption[];
  parties: PartyOption[];
  metals: Array<{
    id: string;
    name: string;
    code?: string;
    purities: Array<{ id: string; label: string; fineness?: string | number }>;
  }>;
  initialItemNames?: ItemNameOption[];
}) {
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [selectedParty, setSelectedParty] = useState<PartyOption | undefined>(undefined);
  const [walkInName, setWalkInName] = useState("");
  const [itemNames, setItemNames] = useState<ItemNameOption[]>(initialItemNames);
  const [itemName, setItemName] = useState("");
  const [metalId, setMetalId] = useState(metals[0]?.id || "");
  const selectedMetal = metals.find((metal) => metal.id === metalId) || metals[0];
  const [purities, setPurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities || [],
  );
  const [purityId, setPurityId] = useState(
    () => defaultPurityId(purities, selectedMetal?.code),
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    const next = selectedMetal?.purities || [];
    setPurities(next);
    setPurityId((prev) =>
      next.some((p) => p.id === prev) ? prev : defaultPurityId(next, selectedMetal?.code),
    );
  }, [metalId, selectedMetal]);

  const allParties = [...customers, ...parties];

  return (
    <form
      className="max-w-3xl space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const party =
          selectedParty || allParties.find((entry) => entry.id === selectedPartyId);
        const result = await createSaleDraftAction({
          invoiceNumber: `CTR-${Date.now()}`,
          date: new Date(),
          buyerName: party?.name || walkInName.trim() || "Walk-in",
          buyerContact: party?.phone || undefined,
          counterpartyId: party?.id || undefined,
          paymentMode: "CASH",
          items: [
            {
              metalId,
              purityId,
              weightGrams: String(form.get("weight") || ""),
              ratePerGram: String(form.get("rate") || ""),
              itemName: String(form.get("item") || "Counter item"),
            },
          ],
        });
        setMessage(
          result.success
            ? `Draft ${result.data?.invoiceNumber || ""} saved. Post it from Sales when the metal leaves the vault.`
            : result.error || "Could not save the draft",
        );
      }}
    >
      <PartyCustomerSelectRow
        customers={customers}
        parties={parties}
        value={selectedPartyId}
        onChange={(id, row) => {
          setSelectedPartyId(id);
          setSelectedParty(row);
          if (id) setWalkInName("");
        }}
        fieldClassName="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs w-full"
        labelClassName="text-xs font-semibold text-[var(--text-secondary)]"
      />

      {!selectedPartyId && (
        <input
          value={walkInName}
          onChange={(e) => setWalkInName(e.target.value)}
          placeholder="Walk-in customer name (optional — defaults to Walk-in)"
          className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-3 py-2 text-xs"
        />
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <ItemNameField
          name="item"
          options={itemNames}
          value={itemName}
          onChange={setItemName}
          onOptionsChange={setItemNames}
          placeholder="Select item..."
          className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs"
        />
        <select
          value={metalId}
          onChange={(event) => setMetalId(event.target.value)}
          className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs"
        >
          {metals.map((metal) => (
            <option key={metal.id} value={metal.id}>
              {metal.name}
            </option>
          ))}
        </select>
        <MetalPurityField
          metalId={metalId}
          metalCode={selectedMetal?.code}
          purities={purities}
          value={purityId}
          onChange={(id) => setPurityId(id)}
          onPuritiesChange={setPurities}
          className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs"
          required
        />
        <input
          name="weight"
          required
          placeholder="Weight grams"
          className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono"
        />
        <input
          name="rate"
          required
          placeholder="Shop rate / g"
          className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs font-mono"
        />
        <button
          type="submit"
          className="rounded-lg bg-[var(--gold)] px-4 py-2 text-xs font-bold text-black sm:col-span-2"
        >
          Save draft sale
        </button>
        {message && (
          <p className="text-xs text-[var(--text-secondary)] sm:col-span-2">{message}</p>
        )}
      </div>
    </form>
  );
}
