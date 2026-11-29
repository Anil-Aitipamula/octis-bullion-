"use client";

import { useRouter } from "next/navigation";
import { transitionChequeAction } from "@/lib/actions/cheque-actions";

export function ChequeActions({ paymentId, state }: { paymentId: string; state: string }) {
  const router = useRouter();
  async function move(next: "PENDING_CLEARANCE" | "CLEARED" | "BOUNCED") {
    const result = await transitionChequeAction(paymentId, next);
    if (!result.success) window.alert(result.error || "Could not update the cheque");
    else router.refresh();
  }
  return (
    <span className="space-x-2">
      {state === "RECEIVED" && <button type="button" className="font-semibold" onClick={() => move("PENDING_CLEARANCE")}>Pending clearance</button>}
      {state === "PENDING_CLEARANCE" && <button type="button" className="font-semibold" onClick={() => move("CLEARED")}>Clear</button>}
      {state !== "BOUNCED" && <button type="button" className="font-semibold text-red-400" onClick={() => move("BOUNCED")}>Bounce</button>}
    </span>
  );
}
