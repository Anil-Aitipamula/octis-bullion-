"use client";

import { useEffect, useRef, useState } from "react";
import { suggestVoucherNumberAction } from "@/backend/actions/voucher-actions";
import type { VoucherPrefix } from "@/shared/voucher/prefixes";
import { isFormattedVoucher, voucherYear } from "@/shared/voucher/parse";

/**
 * Prefills a Gold Shop–style voucher (PREFIX-YY-NNNN).
 * Refreshes when the txn date year changes, unless the user typed a custom value.
 */
export function useSuggestedVoucher(
  prefix: VoucherPrefix,
  date: string,
  enabled = true,
) {
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const userEdited = useRef(false);
  const lastSuggested = useRef("");

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    // Keep a user-typed custom number that already matches PREFIX-YY for this year.
    if (
      userEdited.current &&
      value &&
      isFormattedVoucher(value, prefix) &&
      value.includes(`-${voucherYear(date)}-`)
    ) {
      return;
    }

    setLoading(true);
    suggestVoucherNumberAction(prefix, date || null).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.success) return;
      lastSuggested.current = res.data;
      userEdited.current = false;
      setValue(res.data);
    });

    return () => {
      cancelled = true;
    };
    // Intentionally only re-suggest when date/prefix/enabled change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefix, date, enabled]);

  function onChange(next: string) {
    userEdited.current = next.trim() !== lastSuggested.current;
    setValue(next);
  }

  return { value, setValue: onChange, loading, rawSetValue: setValue };
}
