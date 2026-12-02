"use client";

import { useEffect, useState } from "react";
import { createSaleDraftAction } from "@/backend/actions/sale-actions";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";

export function CounterForm({
  parties,
  metals,
}: {
  parties: Array<{ id: string; name: string; phone: string | null }>;
  metals: Array<{
    id: string;
    name: string;
    code?: string;
    purities: Array<{ id: string; label: string; fineness?: string | number }>;
  }>;
}) {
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

  return (
    <form
      className="grid max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const party = parties.find((entry) => entry.id === String(form.get("party") || ""));
        const result = await createSaleDraftAction({
          invoiceNumber: `CTR-${Date.now()}`,
          date: new Date(),
          buyerName: party?.name || String(form.get("walkIn") || "Counter"),
          buyerContact: party?.phone || undefined,
          counterpartyId: party?.id,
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
      <select
        name="party"
        className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs"
      >
        <option value="">Walk-in</option>
        {parties.map((party) => (
          <option key={party.id} value={party.id}>
            {party.name}
          </option>
        ))}
      </select>
      <input
        name="walkIn"
        placeholder="Walk-in name"
        className="rounded-lg border border-[var(--border-primary)] bg-[var(--bg-input)] px-2 py-2 text-xs"
      />
      <input
        name="item"
        placeholder="Item"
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
      <button className="rounded-lg border border-[var(--border-primary)] text-xs font-bold">
        Save draft
      </button>
      {message && <p className="sm:col-span-2 text-sm">{message}</p>}
    </form>
  );
}
