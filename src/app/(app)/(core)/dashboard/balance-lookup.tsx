"use client";

import { useState } from "react";
import { getPartyOutstandingAction } from "@/backend/actions/payment-actions";
import { outstandingMeaning } from "@/shared/domain/outstanding-sign";
import { formatCurrency } from "@/shared/utils/helpers";

export function BalanceLookup({
  parties,
}: {
  parties: Array<{ id: string; name: string; phone: string | null }>;
}) {
  const [partyId, setPartyId] = useState("");
  const [query, setQuery] = useState("");
  const [text, setText] = useState("Select a party.");
  const filtered = parties
    .filter((party) => {
      const haystack = `${party.name} ${party.phone || ""}`.toLowerCase();
      return haystack.includes(query.trim().toLowerCase());
    })
    .slice(0, 8);

  return (
    <section
      className="rounded-2xl border p-4"
      style={{ background: "#fdf8f0", borderColor: "#e8c990" }}
    >
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "#9a7209" }}>
        Get balance
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name or contact"
          className="input-gold !w-auto h-9 min-w-[10rem] px-2.5 text-xs"
        />
        <select
          value={partyId}
          onChange={(event) => setPartyId(event.target.value)}
          className="input-gold !w-auto h-9 min-w-0 px-2.5 text-xs"
        >
          <option value="">Party</option>
          {filtered.map((party) => (
            <option key={party.id} value={party.id}>
              {party.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-gold rounded-xl px-3 py-2 text-xs font-bold"
          onClick={async () => {
            if (!partyId) return;
            const result = await getPartyOutstandingAction(partyId);
            if (!result.success || !result.data) {
              setText(result.error || "Balance unavailable");
              return;
            }
            const net = String(result.data.netOutstanding);
            setText(
              `${result.data.counterparty.name}: ${formatCurrency(net)}. ${outstandingMeaning(net)}`
            );
          }}
        >
          Get balance
        </button>
      </div>
      <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{text}</p>
      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
        This is the party cash balance. Gold, silver, shop cash, and shop bank stay on their own
        figures.
      </p>
    </section>
  );
}
