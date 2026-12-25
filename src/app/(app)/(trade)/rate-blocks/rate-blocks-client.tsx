"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  BookmarkCheck,
  Plus,
  Search,
  Clock,
  XCircle,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Coins,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { formatPartyLabel } from "@/shared/utils/helpers";
import { DateFilterBar, useUrlDateRange } from "@/frontend/components/ui/date-filter-bar";
import { GsKpiCard, GsKpiGrid } from "@/frontend/components/ui/gs-kpi";
import { inDateRange } from "@/shared/utils/dates";
import {
  createRateBlockAction,
  cancelRateBlockAction,
  recordPurchaseDeliveryAction,
} from "@/backend/actions/rate-block-actions";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";

interface SerializedBlock {
  id: string;
  blockNumber: string;
  counterpartyId: string;
  metalId: string;
  purityId: string;
  blockedWeightGrams: string;
  blockedRatePerGram: string;
  totalBlockedAmount: string;
  advanceAmount: string;
  fulfilledWeightGrams: string;
  origin?: string | null;
  bookingSide?: "SALE" | "PURCHASE" | null;
  deliveryLog?: string | null;
  fulfillments: Array<{ saleId: string; fulfilledWeightGrams: string; status: "ACTIVE" | "REVERSED"; invoiceNumber: string }>;
  validUntil: string;
  status: "ACTIVE" | "FULFILLED" | "EXPIRED" | "CANCELLED";
  fulfilledSaleId: string | null;
  notes: string | null;
  createdAt: string;
  counterparty: {
    id: string;
    name: string;
    phone?: string | null;
    type: string;
  } | null;
  metal: {
    id: string;
    name: string;
    code: string;
  } | null;
  purity: {
    id: string;
    label: string;
    fineness: string;
  } | null;
  fulfilledSale: {
    id: string;
    invoiceNumber: string;
    totalAmount: string;
    status: string;
  } | null;
  createdBy: {
    id: string;
    name: string;
  } | null;
}

interface CounterpartyItem {
  id: string;
  name: string;
  phone?: string | null;
  type: string;
  serialNumber?: string | null;
  alias?: string | null;
}

interface MetalItem {
  id: string;
  name: string;
  code: string;
  purities: {
    id: string;
    label: string;
    fineness: string;
    isActive?: boolean;
  }[];
}

interface Props {
  initialBlocks: SerializedBlock[];
  counterparties: CounterpartyItem[];
  metals: MetalItem[];
  userRole: string;
}

export function RateBlocksClient({
  initialBlocks,
  counterparties,
  metals,
  userRole,
}: Props) {
  const router = useRouter();
  const [blocks, setBlocks] = useState<SerializedBlock[]>(initialBlocks);

  useEffect(() => {
    setBlocks(initialBlocks);
  }, [initialBlocks]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<SerializedBlock | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form states for Book Modal
  const [formData, setFormData] = useState({
    counterpartyId: "",
    metalId: metals[0]?.id || "",
    purityId: defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
    blockedWeightGrams: "",
    blockedRatePerGram: "",
    advanceAmount: "0",
    validHours: 4,
    notes: "",
    origin: "",
    bookingSide: "SALE" as "SALE" | "PURCHASE",
  });

  const selectedMetal = metals.find((x) => x.id === formData.metalId);
  const [availablePurities, setAvailablePurities] = useState<PurityRow[]>(
    () => selectedMetal?.purities || [],
  );

  useEffect(() => {
    const next = selectedMetal?.purities || [];
    setAvailablePurities(next);
    setFormData((prev) => ({
      ...prev,
      purityId: next.some((p) => p.id === prev.purityId && p.isActive !== false)
        ? prev.purityId
        : defaultPurityId(next, selectedMetal?.code),
    }));
  }, [formData.metalId, selectedMetal]);

  // Derived calculations for Booking modal
  const modalCalculations = useMemo(() => {
    const weight = parseFloat(formData.blockedWeightGrams) || 0;
    const rate = parseFloat(formData.blockedRatePerGram) || 0;
    const advance = parseFloat(formData.advanceAmount) || 0;
    const total = weight * rate;
    const balance = Math.max(0, total - advance);
    return { total, balance, advance };
  }, [formData.blockedWeightGrams, formData.blockedRatePerGram, formData.advanceAmount]);

  // Metrics summary
  const metrics = useMemo(() => {
    const activeBlocks = blocks.filter((b) => b.status === "ACTIVE");
    const activeCount = activeBlocks.length;
    const totalGrams = activeBlocks.reduce((acc, b) => acc + parseFloat(b.blockedWeightGrams || "0"), 0);
    const totalValue = activeBlocks.reduce((acc, b) => acc + parseFloat(b.totalBlockedAmount || "0"), 0);
    const totalAdvance = activeBlocks.reduce((acc, b) => acc + parseFloat(b.advanceAmount || "0"), 0);

    return {
      activeCount,
      totalGrams,
      totalValue,
      totalAdvance,
    };
  }, [blocks]);

  const { dateFrom, dateTo } = useUrlDateRange();

  // Filtered blocks
  const filteredBlocks = useMemo(() => {
    return blocks.filter((b) => {
      if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
      if (!inDateRange(b.createdAt, dateFrom, dateTo)) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchesNumber = b.blockNumber.toLowerCase().includes(q);
        const matchesParty = b.counterparty?.name.toLowerCase().includes(q)
          || (b.counterparty?.phone || "").toLowerCase().includes(q);
        const matchesNotes = b.notes?.toLowerCase().includes(q);
        if (!matchesNumber && !matchesParty && !matchesNotes) return false;
      }
      return true;
    });
  }, [blocks, statusFilter, search, dateFrom, dateTo]);

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await createRateBlockAction({
      counterpartyId: formData.counterpartyId,
      metalId: formData.metalId,
      purityId: formData.purityId,
      blockedWeightGrams: formData.blockedWeightGrams,
      blockedRatePerGram: formData.blockedRatePerGram,
      advanceAmount: formData.advanceAmount,
      validHours: Number(formData.validHours),
      notes: formData.notes,
      origin: formData.origin,
      bookingSide: formData.bookingSide,
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to book rate");
      return;
    }

    setIsBookModalOpen(false);
    setFormData({
      counterpartyId: "",
      metalId: metals[0]?.id || "",
      purityId: defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
      blockedWeightGrams: "",
      blockedRatePerGram: "",
      advanceAmount: "0",
      validHours: 4,
      notes: "",
      origin: "",
      bookingSide: "SALE",
    });
    router.refresh();
  };

  const handleCancelBlock = async () => {
    if (!selectedBlock || !cancelReason.trim()) return;
    setLoading(true);
    setError(null);

    const res = await cancelRateBlockAction({
      blockId: selectedBlock.id,
      reason: cancelReason.trim(),
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to cancel block");
      return;
    }

    setIsCancelModalOpen(false);
    setSelectedBlock(null);
    setCancelReason("");
    router.refresh();
  };

  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const formatRemainingTime = (validUntilStr: string, status: string) => {
    if (status !== "ACTIVE" || nowMs == null) return null;
    const diff = new Date(validUntilStr).getTime() - nowMs;
    if (diff <= 0) return "Expired just now";
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) return `${hours}h ${mins}m left`;
    return `${mins}m left`;
  };

  const fmtGrams = (n: number) =>
    n.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const fmtMoney = (n: number) =>
    `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setIsBookModalOpen(true)}
          className="btn-gold inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          Book Rate
        </button>
      </div>

      <GsKpiGrid cols={4}>
        <GsKpiCard
          label="Active bookings"
          value={metrics.activeCount}
          sub="Pending physical sale execution"
          icon={BookmarkCheck}
          tone="success"
        />
        <GsKpiCard
          label="Reserved weight"
          value={`${fmtGrams(metrics.totalGrams)} g`}
          sub="Recorded on bookings. Stock is not reserved."
          icon={Coins}
          tone="gold"
        />
        <GsKpiCard
          label="Booked order value"
          value={fmtMoney(metrics.totalValue)}
          sub="Gross locked turnover"
          icon={TrendingUp}
          tone="brown"
        />
        <GsKpiCard
          label="Advance deposits held"
          value={fmtMoney(metrics.totalAdvance)}
          sub="Stored on the booking. No payment is posted."
          icon={Wallet}
          tone="warm"
        />
      </GsKpiGrid>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] p-1 overflow-x-auto">
          {["ALL", "ACTIVE", "FULFILLED", "EXPIRED", "CANCELLED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? "bg-[var(--gs-primary)] text-white shadow-sm"
                  : "text-[var(--brown-light)] hover:bg-[var(--cream-dark)] hover:text-[var(--brown)]"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <DateFilterBar />
        <div className="relative w-full min-w-0 sm:w-52 sm:shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party or block..."
            className="input-gold !w-full h-9 text-xs"
            style={{ paddingLeft: "2rem" }}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">Bookings register</h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filteredBlocks.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-left text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2 font-semibold">Block</th>
                <th className="px-3 py-2 font-semibold">Customer / Party</th>
                <th className="px-3 py-2 font-semibold">Metal &amp; Purity</th>
                <th className="px-3 py-2 text-right font-semibold">Weight (g)</th>
                <th className="px-3 py-2 text-right font-semibold">Locked Rate (₹/g)</th>
                <th className="px-3 py-2 text-right font-semibold">Total (₹)</th>
                <th className="px-3 py-2 text-right font-semibold">Advance (₹)</th>
                <th className="px-3 py-2 font-semibold">Validity / Expiry</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBlocks.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[var(--text-tertiary)]">
                    <BookmarkCheck className="w-8 h-8 mx-auto mb-2 opacity-30 text-[var(--gs-primary)]" />
                    <p className="font-medium text-[var(--brown)]">No rate bookings found</p>
                    <p className="text-[11px] mt-0.5">
                      Click &quot;Book Rate&quot; to reserve a price for a customer
                    </p>
                  </td>
                </tr>
              ) : (
                filteredBlocks.map((block) => {
                  const remaining = formatRemainingTime(block.validUntil, block.status);
                  return (
                    <tr
                      key={block.id}
                      className="border-t border-[var(--gs-border)] hover:bg-[var(--cream)]/60 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-[var(--brown)]">
                        {block.blockNumber}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[var(--text-primary)]">
                          {block.counterparty?.name || "Direct Customer"}
                        </div>
                        {block.counterparty?.phone && (
                          <div className="text-[11px] text-[var(--text-tertiary)]">
                            {block.counterparty.phone}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-[var(--text-primary)]">{block.metal?.name}</span>{" "}
                        <span className="text-[var(--text-tertiary)]">
                          ({block.purity?.label || "—"})
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium">
                        <div>{parseFloat(block.blockedWeightGrams).toFixed(3)} g</div>
                        <div className="text-[10px] text-[var(--text-tertiary)]">
                          {block.bookingSide === "PURCHASE" ? "Purchase" : "Sale"}
                          {block.origin ? ` · ${block.origin}` : ""} · Done{" "}
                          {parseFloat(block.fulfilledWeightGrams).toFixed(3)} · Left{" "}
                          {(
                            parseFloat(block.blockedWeightGrams) -
                            parseFloat(block.fulfilledWeightGrams)
                          ).toFixed(3)}
                        </div>
                        {block.deliveryLog ? (
                          <div className="text-[10px] text-[var(--text-tertiary)] whitespace-pre-line">
                            {block.deliveryLog}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--text-primary)]">
                        ₹{parseFloat(block.blockedRatePerGram).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-[var(--text-primary)]">
                        ₹
                        {parseFloat(block.totalBlockedAmount).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-[var(--brown)]">
                        ₹
                        {parseFloat(block.advanceAmount).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col">
                          <span className="text-[11px] text-[var(--text-tertiary)]">
                            {new Date(block.validUntil).toLocaleString("en-IN", {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              timeZone: "Asia/Kolkata",
                            })}
                          </span>
                          {remaining && (
                            <span className="text-[10px] font-medium text-amber-700 flex items-center gap-1 mt-0.5">
                              <Clock className="w-3 h-3" />
                              {remaining}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {block.status === "ACTIVE" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--gs-primary)]/10 text-[var(--brown)] border border-emerald-500/25">
                            ACTIVE
                          </span>
                        )}
                        {block.status === "FULFILLED" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--gs-primary)]/15 text-[var(--brown)] border border-[var(--gs-primary)]/30">
                            FULFILLED
                          </span>
                        )}
                        {block.status === "EXPIRED" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--cream-dark)] text-[var(--text-secondary)] border border-[var(--gs-border)]">
                            EXPIRED
                          </span>
                        )}
                        {block.status === "CANCELLED" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-700 border border-rose-500/25">
                            CANCELLED
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {block.fulfillments.length > 0 && (
                          <div className="mb-1 text-[10px] text-[var(--text-tertiary)]">
                            {block.fulfillments
                              .map(
                                (f) =>
                                  `${f.invoiceNumber} ${f.fulfilledWeightGrams}g${
                                    f.status === "REVERSED" ? " (reversed)" : ""
                                  }`,
                              )
                              .join(" · ")}
                          </div>
                        )}
                        {block.status === "ACTIVE" && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const left = Math.max(
                                  0,
                                  parseFloat(block.blockedWeightGrams) -
                                    parseFloat(block.fulfilledWeightGrams || "0"),
                                );
                                if ((block.bookingSide || "SALE") === "PURCHASE") {
                                  const entered = window.prompt(
                                    "Delivery weight in grams. This does not create a purchase.",
                                  );
                                  if (!entered) return;
                                  void recordPurchaseDeliveryAction(block.id, entered).then(() =>
                                    router.refresh(),
                                  );
                                  return;
                                }
                                router.push(
                                  `/sales?rateBlockId=${block.id}&counterpartyId=${block.counterpartyId}&weight=${left}&rate=${block.blockedRatePerGram}`,
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--gs-primary)] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[var(--gs-primary)]/90 transition-colors cursor-pointer"
                              title="Create Sale using locked rate"
                            >
                              {(block.bookingSide || "SALE") === "PURCHASE"
                                ? "Record delivery"
                                : "Fulfill Sale"}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBlock(block);
                                setIsCancelModalOpen(true);
                              }}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Cancel rate booking"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        {block.status === "FULFILLED" && block.fulfilledSale && (
                          <span className="text-[11px] text-[var(--text-tertiary)] font-mono">
                            Inv {block.fulfilledSale.invoiceNumber}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isBookModalOpen && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl">
            <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 p-5">
              <div>
                <h3 className="text-base font-bold text-[var(--brown)] flex items-center gap-2">
                  <BookmarkCheck className="w-5 h-5 text-[var(--gs-primary)]" />
                  Book Metal Rate
                </h3>
                <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                  Save the party, weight, rate, and validity. The advance figure stays on this booking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBookModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--brown-light)] hover:bg-[var(--cream-dark)] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateBlock} className="overflow-y-auto p-5 space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 text-xs">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                  Customer / Counterparty *
                </label>
                <select
                  required
                  value={formData.counterpartyId}
                  onChange={(e) => setFormData({ ...formData, counterpartyId: e.target.value })}
                  className="input-gold text-xs"
                >
                  <option value="">Select Customer / Party...</option>
                  {counterparties.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      {formatPartyLabel(cp)} {cp.phone ? `(${cp.phone})` : ""} [{cp.type}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Metal *
                  </label>
                  <select
                    value={formData.metalId}
                    onChange={(e) => setFormData({ ...formData, metalId: e.target.value })}
                    className="input-gold text-xs"
                  >
                    {metals.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Purity *
                  </label>
                  <MetalPurityField
                    metalId={formData.metalId}
                    metalCode={selectedMetal?.code}
                    purities={availablePurities}
                    value={formData.purityId}
                    onChange={(id) => setFormData({ ...formData, purityId: id })}
                    onPuritiesChange={setAvailablePurities}
                    className="input-gold text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Blocked Weight (g) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    placeholder="e.g. 50.000"
                    value={formData.blockedWeightGrams}
                    onChange={(e) => setFormData({ ...formData, blockedWeightGrams: e.target.value })}
                    className="input-gold text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Locked Rate (₹/g) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="e.g. 7550.00"
                    value={formData.blockedRatePerGram}
                    onChange={(e) => setFormData({ ...formData, blockedRatePerGram: e.target.value })}
                    className="input-gold text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Advance Deposit (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={formData.advanceAmount}
                    onChange={(e) => setFormData({ ...formData, advanceAmount: e.target.value })}
                    className="input-gold text-xs font-mono font-semibold text-[var(--brown)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                    Valid For
                  </label>
                  <select
                    value={formData.validHours}
                    onChange={(e) => setFormData({ ...formData, validHours: Number(e.target.value) })}
                    className="input-gold text-xs"
                  >
                    <option value={1}>1 Hour</option>
                    <option value={2}>2 Hours</option>
                    <option value={4}>4 Hours (Standard)</option>
                    <option value={8}>8 Hours (Full Shift)</option>
                    <option value={24}>24 Hours (Next Day)</option>
                    <option value={48}>48 Hours (2 Days)</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] space-y-1 text-xs">
                <div className="flex justify-between text-[var(--text-tertiary)]">
                  <span>Gross Blocked Value:</span>
                  <span className="font-mono font-bold text-[var(--text-primary)]">
                    {fmtMoney(modalCalculations.total)}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--text-tertiary)]">
                  <span>Advance Received:</span>
                  <span className="font-mono text-[var(--brown)] font-semibold">
                    − {fmtMoney(modalCalculations.advance)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[var(--gs-border)] pt-1 font-semibold">
                  <span className="text-[var(--brown)]">Payable at Fulfillment:</span>
                  <span className="font-mono text-[var(--gs-primary)] font-bold">
                    {fmtMoney(modalCalculations.balance)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                  Origin
                </label>
                <input
                  type="text"
                  value={formData.origin}
                  onChange={(e) => setFormData({ ...formData, origin: e.target.value })}
                  placeholder="Counter, phone, job work"
                  className="input-gold text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                  Booking
                </label>
                <select
                  value={formData.bookingSide}
                  onChange={(e) =>
                    setFormData({ ...formData, bookingSide: e.target.value as "SALE" | "PURCHASE" })
                  }
                  className="input-gold text-xs"
                >
                  <option value="SALE">Sale booking</option>
                  <option value="PURCHASE">Purchase booking</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                  Notes
                </label>
                <input
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="input-gold text-xs"
                />
              </div>

              <div className="flex flex-col items-center justify-end gap-2 border-t border-[var(--gs-border)] pt-4 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setIsBookModalOpen(false)}
                  className="w-full sm:w-auto rounded-xl border border-[var(--gs-border)] px-4 py-2.5 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-gold w-full sm:w-auto rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {loading ? "Booking..." : "Confirm Rate Booking"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCancelModalOpen && selectedBlock && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--brown)] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Cancel Rate Booking {selectedBlock.blockNumber}
            </h3>
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              Cancel the price lock for {selectedBlock.counterparty?.name}?
              {parseFloat(selectedBlock.advanceAmount) > 0 && (
                <span className="block mt-1 text-amber-700 font-medium">
                  An advance of ₹{parseFloat(selectedBlock.advanceAmount).toFixed(2)} is stored on
                  this booking. Cancelling it does not post or reverse a payment.
                </span>
              )}
            </p>

            <div className="mt-4">
              <label className="block text-xs font-bold uppercase tracking-wide text-[var(--brown-light)] mb-1">
                Reason for cancellation *
              </label>
              <textarea
                required
                rows={3}
                placeholder="e.g. Customer cancelled order, refund processed"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="input-gold text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[var(--gs-border)]">
              <button
                type="button"
                onClick={() => {
                  setIsCancelModalOpen(false);
                  setSelectedBlock(null);
                }}
                className="rounded-xl border border-[var(--gs-border)] px-3.5 py-1.5 text-xs font-semibold text-[var(--brown)] hover:bg-[var(--cream)] cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={loading || !cancelReason.trim()}
                onClick={handleCancelBlock}
                className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                {loading ? "Cancelling..." : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
