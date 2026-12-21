"use client";

import { useTransition } from "react";
import { getRecordedTradeSettlementAction } from "@/backend/actions/trade-settlement-actions";
import type { RecordedTradeSettlement, TradeKind } from "@/shared/types/recorded-trade-settlement";

export function CorrectRecordedSettlement({
  trade,
  id,
  correction,
  disabled,
  onChange,
  onError,
}: {
  trade: TradeKind;
  id: string;
  correction: RecordedTradeSettlement | null;
  disabled?: boolean;
  onChange: (value: RecordedTradeSettlement | null) => void;
  onError: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-1 rounded-lg border border-[var(--gs-border)] px-3 py-2 text-xs">
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() => {
          if (correction) {
            onChange(null);
            return;
          }
          startTransition(async () => {
            const result = await getRecordedTradeSettlementAction(trade, id);
            if (result.data) onChange(result.data);
            else onError(result.error || "Failed to load the recorded settlement.");
          });
        }}
        className="font-semibold text-[var(--gs-primary)] hover:underline disabled:opacity-50"
      >
        {pending ? "Loading settlement…" : correction ? "Back to adding payments" : "Correct recorded settlement"}
      </button>
      {correction && (
        <p className="text-[var(--text-muted)]">
          Saving replaces the recorded installments with the amounts below, using the voucher date.
          Clear the amounts to remove the settlement.
        </p>
      )}
    </div>
  );
}
