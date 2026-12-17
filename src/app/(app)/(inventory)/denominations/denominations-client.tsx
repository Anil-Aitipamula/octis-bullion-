"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Coins,
  Calculator,
  Plus,
  Search,
  Sparkles,
  Layers,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  PackageCheck,
  Percent,
  Check,
  TrendingUp,
  Table,
  BadgeIndianRupee,
  ArrowRightLeft,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createDenominationAction,
  updateDenominationAction,
  deleteDenominationAction,
  calculateDenominationBreakdownAction,
  getDenominationRateBoardAction,
  seedStandardDenominationsAction,
  listDenominationsAction,
} from "@/backend/actions/denomination-actions";
import { MetalPurityField } from "@/frontend/components/ui/metal-purity-field";
import { SettingsModalFrame } from "@/frontend/components/ui/settings-modal-frame";
import { defaultPurityId, type PurityRow } from "@/shared/purity/match";

interface DenominationItem {
  id: string;
  metalId: string;
  purityId: string;
  type: "BAR" | "COIN";
  name: string;
  weightGrams: string;
  premiumAmount: string;
  isActive: boolean;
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
}

export interface RateBoardItem {
  id: string;
  name: string;
  type: "BAR" | "COIN";
  weightGrams: number;
  premiumAmount: number;
  metalAmount: number;
  totalAmount: number;
  effectiveRatePerGram: number;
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

interface RateItem {
  metalId: string;
  purityId: string;
  sellRate: string;
  buyRate: string;
}

interface Props {
  initialDenominations: DenominationItem[];
  metals: MetalItem[];
  rates: RateItem[];
  userRole: string;
}

function normalizeDenominationItem(
  raw: any,
  metals: MetalItem[],
): DenominationItem {
  const metalFromList = metals.find((m) => m.id === raw.metalId);
  const metal = raw.metal
    ? { id: raw.metal.id, name: raw.metal.name, code: raw.metal.code }
    : metalFromList
      ? { id: metalFromList.id, name: metalFromList.name, code: metalFromList.code }
      : null;
  const purityFromList = metalFromList?.purities.find((p) => p.id === raw.purityId);
  const purity = raw.purity
    ? {
        id: raw.purity.id,
        label: raw.purity.label,
        fineness: String(raw.purity.fineness),
      }
    : purityFromList
      ? {
          id: purityFromList.id,
          label: purityFromList.label,
          fineness: String(purityFromList.fineness),
        }
      : null;

  return {
    id: raw.id,
    metalId: String(raw.metalId || ""),
    purityId: String(raw.purityId || ""),
    type: (raw.type as "BAR" | "COIN") || "BAR",
    name: String(raw.name || ""),
    weightGrams: String(raw.weightGrams ?? "0"),
    premiumAmount: String(raw.premiumAmount ?? "0"),
    isActive: raw.isActive !== false,
    metal,
    purity,
  };
}

function sortCatalogue(items: DenominationItem[]) {
  return [...items].sort(
    (a, b) => parseFloat(b.weightGrams) - parseFloat(a.weightGrams),
  );
}

export function DenominationsClient({
  initialDenominations,
  metals,
  rates,
  userRole,
}: Props) {
  const router = useRouter();
  const isAdmin = userRole === "ADMIN";
  const [activeTab, setActiveTab] = useState<"calculator" | "rate-board" | "catalogue">("calculator");
  const [denominations, setDenominations] = useState<DenominationItem[]>(initialDenominations);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDenominations(initialDenominations);
  }, [initialDenominations]);

  // Calculator State
  const [calcMode, setCalcMode] = useState<"WEIGHT" | "BUDGET">("WEIGHT");
  const [calcMetalId, setCalcMetalId] = useState(metals[0]?.id || "");
  const [calcPurityId, setCalcPurityId] = useState(
    () => defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
  );
  const [calcWeight, setCalcWeight] = useState("118");
  const [calcBudget, setCalcBudget] = useState("500000");
  const [calcRate, setCalcRate] = useState("7500");
  const [breakdownResult, setBreakdownResult] = useState<any>(null);

  // Rate Board State
  const [rbMetalId, setRbMetalId] = useState(metals[0]?.id || "");
  const [rbPurityId, setRbPurityId] = useState(
    () => defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
  );
  const [rbRate, setRbRate] = useState("7500");
  const [rateBoardItems, setRateBoardItems] = useState<RateBoardItem[]>([]);
  const [rbLoading, setRbLoading] = useState(false);

  const calcMetal = metals.find((m) => m.id === calcMetalId);
  const [calcPurities, setCalcPurities] = useState<PurityRow[]>(() => calcMetal?.purities || []);
  useEffect(() => {
    const next = calcMetal?.purities || [];
    setCalcPurities(next);
    setCalcPurityId((prev) =>
      next.some((p) => p.id === prev && p.isActive !== false) ? prev : defaultPurityId(next, calcMetal?.code),
    );
  }, [calcMetalId, calcMetal]);

  const rbMetal = metals.find((m) => m.id === rbMetalId);
  const [rbPurities, setRbPurities] = useState<PurityRow[]>(() => rbMetal?.purities || []);
  useEffect(() => {
    const next = rbMetal?.purities || [];
    setRbPurities(next);
    setRbPurityId((prev) =>
      next.some((p) => p.id === prev && p.isActive !== false) ? prev : defaultPurityId(next, rbMetal?.code),
    );
  }, [rbMetalId, rbMetal]);

  // Auto-fill live rate if available for Calculator
  useEffect(() => {
    const live = rates.find((r) => r.metalId === calcMetalId && r.purityId === calcPurityId);
    if (live && live.sellRate && parseFloat(live.sellRate) > 0) {
      setCalcRate(live.sellRate);
    }
  }, [calcMetalId, calcPurityId, rates]);

  // Auto-fill live rate if available for Rate Board
  useEffect(() => {
    const live = rates.find((r) => r.metalId === rbMetalId && r.purityId === rbPurityId);
    if (live && live.sellRate && parseFloat(live.sellRate) > 0) {
      setRbRate(live.sellRate);
    }
  }, [rbMetalId, rbPurityId, rates]);

  // Fetch Rate Board data
  const fetchRateBoard = useCallback(async () => {
    if (!rbMetalId || !rbPurityId || !rbRate || parseFloat(rbRate) <= 0) {
      setRateBoardItems([]);
      return;
    }
    setRbLoading(true);
    const res = await getDenominationRateBoardAction(rbMetalId, rbPurityId, rbRate);
    setRbLoading(false);
    if (res.success && res.data) {
      setRateBoardItems(res.data.items);
    }
  }, [rbMetalId, rbPurityId, rbRate]);

  useEffect(() => {
    if (activeTab === "rate-board") {
      void fetchRateBoard();
    }
  }, [activeTab, fetchRateBoard]);

  // Catalogue Filters
  const [catMetalFilter, setCatMetalFilter] = useState("ALL");
  const [catTypeFilter, setCatTypeFilter] = useState<"ALL" | "BAR" | "COIN">("ALL");
  const [catSearch, setCatSearch] = useState("");

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DenominationItem | null>(null);

  // Add Form State
  const [addForm, setAddForm] = useState({
    metalId: metals[0]?.id || "",
    purityId: defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
    type: "COIN" as "BAR" | "COIN",
    name: "",
    weightGrams: "",
    premiumAmount: "0",
  });

  const [editForm, setEditForm] = useState({
    metalId: "",
    purityId: "",
    type: "COIN" as "BAR" | "COIN",
    name: "",
    weightGrams: "",
    premiumAmount: "0",
    isActive: true,
  });

  const addMetal = metals.find((m) => m.id === addForm.metalId);
  const editMetal = metals.find((m) => m.id === editForm.metalId);
  const [addPurities, setAddPurities] = useState<PurityRow[]>(() => addMetal?.purities || []);
  const [editPurities, setEditPurities] = useState<PurityRow[]>([]);
  useEffect(() => {
    const next = addMetal?.purities || [];
    setAddPurities(next);
    setAddForm((prev) => ({
      ...prev,
      purityId: next.some((p) => p.id === prev.purityId && p.isActive !== false)
        ? prev.purityId
        : defaultPurityId(next, addMetal?.code),
    }));
  }, [addForm.metalId, addMetal]);

  useEffect(() => {
    if (!editingItem) return;
    const next = editMetal?.purities || [];
    setEditPurities(next);
    setEditForm((prev) => ({
      ...prev,
      purityId: next.some((p) => p.id === prev.purityId)
        ? prev.purityId
        : defaultPurityId(next, editMetal?.code),
    }));
  }, [editForm.metalId, editMetal, editingItem]);

  // Handle Calculate
  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const targetVal = calcMode === "BUDGET" ? calcBudget : calcWeight;
    const res = await calculateDenominationBreakdownAction(
      targetVal,
      calcMetalId,
      calcPurityId,
      calcRate,
      {
        calculationMode: calcMode,
        budgetAmount: calcMode === "BUDGET" ? calcBudget : undefined,
      }
    );

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to calculate breakdown");
      return;
    }

    setBreakdownResult(res.data);
  };

  // Run calculation once on mount if we have denominations
  useEffect(() => {
    if (denominations.length > 0 && !breakdownResult) {
      void calculateDenominationBreakdownAction(
        calcWeight,
        calcMetalId,
        calcPurityId,
        calcRate,
        { calculationMode: "WEIGHT" }
      ).then((res) => {
        if (res.success) setBreakdownResult(res.data);
      });
    }
  }, [denominations.length]);

  const refreshCatalogue = async () => {
    const res = await listDenominationsAction();
    if (res.success && Array.isArray(res.data)) {
      setDenominations(
        sortCatalogue(res.data.map((row) => normalizeDenominationItem(row, metals))),
      );
    }
    router.refresh();
  };

  // Handle Seed
  const handleSeed = async () => {
    setLoading(true);
    const res = await seedStandardDenominationsAction();
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to seed catalogue");
    } else {
      await refreshCatalogue();
    }
  };

  // Handle Add
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await createDenominationAction({
      metalId: addForm.metalId,
      purityId: addForm.purityId,
      type: addForm.type,
      name: addForm.name,
      weightGrams: addForm.weightGrams,
      premiumAmount: addForm.premiumAmount,
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to create denomination");
      return;
    }

    if (res.data) {
      const created = normalizeDenominationItem(res.data, metals);
      setDenominations((prev) => sortCatalogue([created, ...prev.filter((d) => d.id !== created.id)]));
    } else {
      await refreshCatalogue();
    }

    setIsAddModalOpen(false);
    setAddForm({
      metalId: metals[0]?.id || "",
      purityId: defaultPurityId(metals[0]?.purities || [], metals[0]?.code),
      type: "COIN",
      name: "",
      weightGrams: "",
      premiumAmount: "0",
    });
    router.refresh();
  };

  const openEditModal = (d: DenominationItem) => {
    const metal = metals.find((m) => m.id === d.metalId);
    setError(null);
    setEditPurities(metal?.purities || []);
    setEditForm({
      metalId: d.metalId,
      purityId: d.purityId,
      type: d.type,
      name: d.name,
      weightGrams: d.weightGrams,
      premiumAmount: d.premiumAmount,
      isActive: d.isActive,
    });
    setEditingItem(d);
  };

  // Handle full denomination edit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setLoading(true);
    setError(null);

    const res = await updateDenominationAction({
      id: editingItem.id,
      metalId: editForm.metalId,
      purityId: editForm.purityId,
      type: editForm.type,
      name: editForm.name,
      weightGrams: editForm.weightGrams,
      premiumAmount: editForm.premiumAmount,
      isActive: editForm.isActive,
    });

    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to update denomination");
      return;
    }

    if (res.data) {
      const updated = normalizeDenominationItem(res.data, metals);
      setDenominations((prev) =>
        sortCatalogue(prev.map((d) => (d.id === updated.id ? updated : d))),
      );
    } else {
      await refreshCatalogue();
    }

    setEditingItem(null);
    router.refresh();
  };

  const handleDelete = async (d: DenominationItem) => {
    if (!isAdmin) return;
    if (!confirm(`Delete "${d.name}" from the catalogue? This cannot be undone.`)) return;

    setLoading(true);
    setError(null);
    const res = await deleteDenominationAction({ id: d.id });
    setLoading(false);

    if (!res.success) {
      setError(res.error || "Failed to delete denomination");
      return;
    }

    setDenominations((prev) => prev.filter((row) => row.id !== d.id));
    if (editingItem?.id === d.id) setEditingItem(null);
    router.refresh();
  };

  const filteredCatalogue = useMemo(() => {
    return denominations.filter((d) => {
      if (catMetalFilter !== "ALL" && d.metalId !== catMetalFilter) return false;
      if (catTypeFilter !== "ALL" && d.type !== catTypeFilter) return false;
      if (catSearch) {
        const q = catSearch.toLowerCase();
        if (!d.name.toLowerCase().includes(q) && !d.weightGrams.includes(q)) return false;
      }
      return true;
    });
  }, [denominations, catMetalFilter, catTypeFilter, catSearch]);

  return (
    <div className="space-y-6">
      {/* Tab Switcher — Gold Shop chip style (matches Masters) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-black/10 bg-black/5 p-1">
          <button
            onClick={() => setActiveTab("calculator")}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === "calculator"
                ? "bg-[#C59A58] text-white shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Breakdown & Budget
          </button>
          <button
            onClick={() => setActiveTab("rate-board")}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === "rate-board"
                ? "bg-[#C59A58] text-white shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            Rate Board
          </button>
          <button
            onClick={() => setActiveTab("catalogue")}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeTab === "catalogue"
                ? "bg-[#C59A58] text-white shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Catalogue ({denominations.length})
          </button>
        </div>

        {activeTab === "catalogue" && denominations.length === 0 && isAdmin && (
          <button
            onClick={handleSeed}
            disabled={loading}
            className="btn-gold flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Seed Standard Catalogue (1g to 1kg)
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
          {error}
        </div>
      )}

      {/* TAB 1: CALCULATOR (WEIGHT + BUDGET TAKER) */}
      {activeTab === "calculator" && (
        <div className="space-y-6">
          {/* Input Box */}
          <div className="p-5 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--brown)] flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[var(--gs-primary)]" />
                  Physical Bullion Breakdown & Budget Optimizer
                </h3>
                <p className="text-xs text-[var(--brown-light)] mt-0.5">
                  Calculate the exact allocation of physical minted coins and cast bars by either target weight or total customer budget.
                </p>
              </div>

              {/* Mode Toggle */}
              <div className="flex items-center gap-1 self-start rounded-xl border border-black/10 bg-black/5 p-1 sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCalcMode("WEIGHT")}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    calcMode === "WEIGHT"
                      ? "bg-[#C59A58] text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  By Weight (grams)
                </button>
                <button
                  type="button"
                  onClick={() => setCalcMode("BUDGET")}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    calcMode === "BUDGET"
                      ? "bg-[#C59A58] text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <BadgeIndianRupee className="w-3.5 h-3.5" />
                  By Budget (₹ Amount)
                </button>
              </div>
            </div>

            <form onSubmit={handleCalculate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Metal</label>
                <select
                  value={calcMetalId}
                  onChange={(e) => setCalcMetalId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                >
                  {metals.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Purity</label>
                <MetalPurityField
                  metalId={calcMetalId}
                  metalCode={calcMetal?.code}
                  purities={calcPurities}
                  value={calcPurityId}
                  onChange={(id) => setCalcPurityId(id)}
                  onPuritiesChange={setCalcPurities}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                  required
                />
              </div>

              {calcMode === "WEIGHT" ? (
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Target Weight (grams) *</label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={calcWeight}
                    onChange={(e) => setCalcWeight(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs font-mono font-bold focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                  />
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-[var(--text-primary)]">Customer Budget (₹) *</label>
                    <span className="text-[10px] text-[var(--brown-light)] font-mono">
                      ~{(parseFloat(calcBudget || "0") / (parseFloat(calcRate) || 1)).toFixed(2)}g
                    </span>
                  </div>
                  <input
                    type="number"
                    step="100"
                    required
                    value={calcBudget}
                    onChange={(e) => setCalcBudget(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs font-mono font-bold focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25 text-emerald-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Rate (₹ per gram) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={calcRate}
                  onChange={(e) => setCalcRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs font-mono font-bold focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25 text-[var(--text-primary)]"
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-gold w-full py-2 px-4 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  {calcMode === "BUDGET" ? "Allocate from Budget" : "Decompose Weight"}
                </button>
              </div>
            </form>
          </div>

          {/* Results Display */}
          {breakdownResult && (
            <div className="space-y-4">
              {/* Summary Metrics — Gold Shop KPI tiles */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">
                    {breakdownResult.calculationMode === "BUDGET" ? "Budget committed" : "Allocated weight"}
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                    {breakdownResult.calculationMode === "BUDGET"
                      ? `₹${(breakdownResult.budgetAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
                      : `${breakdownResult.allocatedWeightGrams.toFixed(3)} g`}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    {breakdownResult.calculationMode === "BUDGET"
                      ? `Equiv: ${breakdownResult.targetWeightGrams.toFixed(3)}g (Alloc: ${breakdownResult.allocatedWeightGrams.toFixed(3)}g)`
                      : `Target: ${breakdownResult.targetWeightGrams.toFixed(3)} g`}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">Pure metal value</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                    ₹{breakdownResult.metalTotalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    {breakdownResult.allocatedWeightGrams.toFixed(3)}g @ ₹{breakdownResult.ratePerGram.toFixed(2)}/g
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">Making / minting</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[var(--gold-dark)]">
                    + ₹{breakdownResult.totalPremiumAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    Fabrication & certification premiums
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brown-light)]">Final invoice bill</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[var(--brown)]">
                    ₹{breakdownResult.grandTotalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                    Gross bill including premiums
                  </p>
                </div>
              </div>

              {/* Budget Mode: Change / Balance refund alert */}
              {breakdownResult.calculationMode === "BUDGET" &&
                breakdownResult.unallocatedBudgetAmount !== undefined &&
                breakdownResult.unallocatedBudgetAmount > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      Unspent Budget / Change to Return to Customer:
                    </span>
                    <span className="font-mono font-bold text-sm">
                      ₹{breakdownResult.unallocatedBudgetAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}

              {/* Remainder Alert if target couldn't be covered completely */}
              {breakdownResult.unallocatedWeightGrams > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[var(--gold-dark)] text-xs flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium">
                    <AlertCircle className="w-4 h-4" />
                    Unallocated remainder: {breakdownResult.unallocatedWeightGrams.toFixed(3)}g could not be matched by standard catalogue units.
                  </span>
                  <span className="font-mono font-semibold">
                    Cut piece / Granules value: ₹{(breakdownResult.unallocatedWeightGrams * breakdownResult.ratePerGram).toFixed(2)}
                  </span>
                </div>
              )}

              {/* Physical Vault Picking List Table */}
              <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-[var(--gs-border)] bg-[var(--cream)] flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <PackageCheck className="w-4 h-4 text-emerald-500" />
                    Vault Picking Checklist (Physical Denominations)
                  </h4>
                  <span className="text-[11px] text-[var(--brown-light)] font-medium">
                    {breakdownResult.items.length} denomination line(s)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="table-gold w-full text-xs text-left">
                    <thead>
                      <tr>
                        <th className="py-2.5 px-4">Qty</th>
                        <th className="py-2.5 px-4">Denomination</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4 text-right">Unit Weight</th>
                        <th className="py-2.5 px-4 text-right">Total Weight</th>
                        <th className="py-2.5 px-4 text-right">Minting Premium</th>
                        <th className="py-2.5 px-4 text-right">Metal Value</th>
                        <th className="py-2.5 px-4 text-right">Total Line Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--gs-border)]">
                      {breakdownResult.items.map((item: any, idx: number) => (
                        <tr key={idx} className="hover:bg-[var(--cream)]">
                          <td className="py-3 px-4 font-bold text-[var(--text-primary)] font-mono text-sm">
                            {item.quantity} ×
                          </td>
                          <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                            {item.name}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                item.type === "BAR"
                                  ? "bg-[var(--brown)]/10 text-[var(--brown)] border-[var(--brown)]/20"
                                  : "bg-[var(--gs-primary)]/15 text-[var(--gold-dark)] border-[var(--gs-primary)]/30"
                              }`}
                            >
                              {item.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[var(--brown-light)]">
                            {item.weightGrams.toFixed(3)}g
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-medium text-[var(--text-primary)]">
                            {item.totalWeightGrams.toFixed(3)}g
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[var(--gold-dark)]">
                            ₹{item.totalPremium.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            <span className="text-[10px] text-[var(--brown-light)] block">
                              (₹{item.unitPremium}/pc)
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[var(--brown-light)]">
                            ₹{item.metalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-primary)]">
                            ₹{item.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE DENOMINATION RATE BOARD */}
      {activeTab === "rate-board" && (
        <div className="space-y-6">
          {/* Rate Selector Header */}
          <div className="p-5 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--brown)] flex items-center gap-2">
                  <Table className="w-4 h-4 text-[var(--gs-primary)]" />
                  Live Denomination Retail Rate Matrix
                </h3>
                <p className="text-xs text-[var(--brown-light)] mt-0.5">
                  Converts live base metal rate into denomination-wise retail customer prices (Base metal + making/minting premium).
                </p>
              </div>

              <button
                type="button"
                onClick={() => void fetchRateBoard()}
                disabled={rbLoading}
                className="btn-gold px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 self-start sm:self-auto flex items-center gap-1.5"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                {rbLoading ? "Updating..." : "Refresh Board"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Metal</label>
                <select
                  value={rbMetalId}
                  onChange={(e) => setRbMetalId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                >
                  {metals.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Purity</label>
                <MetalPurityField
                  metalId={rbMetalId}
                  metalCode={rbMetal?.code}
                  purities={rbPurities}
                  value={rbPurityId}
                  onChange={(id) => setRbPurityId(id)}
                  onPuritiesChange={setRbPurities}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">Live Rate (₹ per gram)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={rbRate}
                  onChange={(e) => setRbRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--gs-border)] bg-white text-xs font-mono font-bold focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25 text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>

          {/* Quick Highlight Cards */}
          {rateBoardItems.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { weight: 1, label: "1g Coin" },
                { weight: 10, label: "10g Coin" },
                { weight: 100, label: "100g Bar" },
                { weight: 1000, label: "1kg Good Delivery" },
              ].map((pill) => {
                const item = rateBoardItems.find(
                  (i) => Math.abs(i.weightGrams - pill.weight) < 0.01
                );
                return (
                  <div
                    key={pill.weight}
                    className="p-3 rounded-xl border border-[var(--gs-border)] bg-[var(--cream)] shadow-xs flex flex-col justify-between"
                  >
                    <span className="text-[11px] font-semibold text-[var(--brown-light)] uppercase">
                      {pill.label}
                    </span>
                    <div className="text-lg font-bold font-mono text-[var(--text-primary)] mt-1">
                      {item ? `₹${item.totalAmount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` : "—"}
                    </div>
                    <span className="text-[10px] text-[var(--brown-light)] mt-0.5">
                      {item ? `₹${item.effectiveRatePerGram.toFixed(1)}/g eff.` : "Not in catalogue"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Rate Board Table */}
          <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-[var(--gs-border)] bg-[var(--cream)] flex items-center justify-between">
              <h4 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Coins className="w-4 h-4 text-[var(--gold-dark)]" />
                Physical Denomination Rate Matrix (@ ₹{parseFloat(rbRate || "0").toLocaleString("en-IN", { minimumFractionDigits: 2 })}/g)
              </h4>
              <span className="text-[11px] text-[var(--brown-light)] font-medium">
                {rateBoardItems.length} active denomination(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="table-gold w-full text-xs text-left">
                <thead>
                  <tr>
                    <th className="py-2.5 px-4">Denomination</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Unit Weight</th>
                    <th className="py-2.5 px-4 text-right">Base Metal Value</th>
                    <th className="py-2.5 px-4 text-right">Making / Minting Premium</th>
                    <th className="py-2.5 px-4 text-right">Final Retail Price</th>
                    <th className="py-2.5 px-4 text-right">Effective ₹/g</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gs-border)]">
                  {rateBoardItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[var(--brown-light)]">
                        No active denominations found for this metal and purity.
                      </td>
                    </tr>
                  ) : (
                    rateBoardItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--cream)]">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              item.type === "BAR"
                                ? "bg-[var(--brown)]/10 text-[var(--brown)] border-[var(--brown)]/20"
                                : "bg-[var(--gs-primary)]/15 text-[var(--gold-dark)] border-[var(--gs-primary)]/30"
                            }`}
                          >
                            {item.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-[var(--text-primary)]">
                          {item.weightGrams.toFixed(3)}g
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[var(--brown-light)]">
                          ₹{item.metalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[var(--gold-dark)]">
                          + ₹{item.premiumAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-500 text-sm">
                          ₹{item.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[var(--brown-light)]">
                          ₹{item.effectiveRatePerGram.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setCalcWeight(item.weightGrams.toString());
                              setCalcMetalId(rbMetalId);
                              setCalcPurityId(rbPurityId);
                              setCalcRate(rbRate);
                              setCalcMode("WEIGHT");
                              setActiveTab("calculator");
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[var(--gs-border)] hover:bg-[var(--cream-dark)] text-[11px] font-semibold text-[var(--gs-primary)] transition-colors cursor-pointer"
                          >
                            Decompose
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CATALOGUE MASTER */}
      {activeTab === "catalogue" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <select
                value={catMetalFilter}
                onChange={(e) => setCatMetalFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25"
              >
                <option value="ALL">All Metals</option>
                {metals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 rounded-lg border border-black/10 bg-black/5 p-1">
                {["ALL", "BAR", "COIN"].map((tp) => (
                  <button
                    key={tp}
                    onClick={() => setCatTypeFilter(tp as any)}
                    className={`cursor-pointer rounded px-2.5 py-1 text-xs font-bold ${
                      catTypeFilter === tp
                        ? "bg-[#C59A58] text-white shadow-sm"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tp}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--brown-light)]" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--gs-border)] bg-white text-xs focus:outline-none focus:outline-none focus:border-[#C59A58] focus:ring-1 focus:ring-[#C59A58]/25 w-48"
                />
              </div>

              {isAdmin && (
                <button
                  onClick={() => {
                    setError(null);
                    setIsAddModalOpen(true);
                  }}
                  className="btn-gold flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Item
                </button>
              )}
            </div>
          </div>

          {error && !isAddModalOpen && !editingItem && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          {/* Master Table */}
          <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="table-gold w-full text-xs text-left">
                <thead>
                  <tr>
                    <th className="py-3 px-4">Item Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Metal</th>
                    <th className="py-3 px-4">Purity</th>
                    <th className="py-3 px-4 text-right">Standard Weight</th>
                    <th className="py-3 px-4 text-right">Minting / Making Premium</th>
                    <th className="py-3 px-4">Status</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gs-border)]">
                  {filteredCatalogue.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 8 : 7} className="py-10 text-center text-[var(--brown-light)]">
                        No denominations registered. Click &quot;Seed Standard Catalogue&quot; or &quot;Add Item&quot;.
                      </td>
                    </tr>
                  ) : (
                    filteredCatalogue.map((d) => (
                      <tr key={d.id} className="hover:bg-[var(--cream)]">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                          {d.name}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              d.type === "BAR"
                                ? "bg-[var(--brown)]/10 text-[var(--brown)] border-[var(--brown)]/20"
                                : "bg-[var(--gs-primary)]/15 text-[var(--gold-dark)] border-[var(--gs-primary)]/30"
                            }`}
                          >
                            {d.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium">{d.metal?.name}</td>
                        <td className="py-3 px-4 text-[var(--brown-light)]">{d.purity?.label}</td>
                        <td className="py-3 px-4 text-right font-mono font-medium">
                          {parseFloat(d.weightGrams).toFixed(3)} g
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[var(--gold-dark)]">
                          ₹{parseFloat(d.premiumAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4">
                          {d.isActive ? (
                            <span className="text-[10px] font-semibold text-emerald-500">ACTIVE</span>
                          ) : (
                            <span className="text-[10px] font-semibold text-[var(--brown-light)]">INACTIVE</span>
                          )}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(d)}
                                className="p-1 rounded-md hover:bg-[var(--cream-dark)] text-[var(--brown-light)] hover:text-[var(--text-primary)] cursor-pointer"
                                title="Edit denomination"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(d)}
                                disabled={loading}
                                className="p-1 rounded-md hover:bg-red-50 text-[var(--brown-light)] hover:text-red-600 cursor-pointer disabled:opacity-50"
                                title="Delete denomination"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {isAddModalOpen && (
        <SettingsModalFrame onClose={() => setIsAddModalOpen(false)}>
          <h3 className="mb-1 text-base font-bold text-[var(--text-primary)]">
            Add New Metal Denomination
          </h3>
          <p className="mb-4 text-xs text-[var(--text-muted)]">
            Register a minted coin or cast bar in the system catalogue
          </p>

          {error && (
            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <form onSubmit={handleAddSubmit} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-[var(--brown)]">Denomination Name *</label>
              <input
                type="text"
                required
                value={addForm.name}
                onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Metal</label>
                <select
                  value={addForm.metalId}
                  onChange={(e) => setAddForm({ ...addForm, metalId: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                >
                  {metals.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Purity</label>
                <MetalPurityField
                  metalId={addForm.metalId}
                  metalCode={addMetal?.code}
                  purities={addPurities}
                  value={addForm.purityId}
                  onChange={(id) => setAddForm({ ...addForm, purityId: id })}
                  onPuritiesChange={setAddPurities}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Type</label>
                <select
                  value={addForm.type}
                  onChange={(e) => setAddForm({ ...addForm, type: e.target.value as "BAR" | "COIN" })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="COIN">COIN</option>
                  <option value="BAR">BAR</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Weight (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={addForm.weightGrams}
                  onChange={(e) => setAddForm({ ...addForm, weightGrams: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 font-mono text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Premium (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={addForm.premiumAmount}
                  onChange={(e) => setAddForm({ ...addForm, premiumAmount: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 font-mono text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--gs-border)] pt-2">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="rounded-lg border border-[var(--gs-border)] px-3.5 py-1.5 font-semibold text-[var(--brown)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="btn-gold rounded-lg px-3.5 py-1.5 font-semibold disabled:opacity-50"
              >
                {loading ? "Saving…" : "Save Item"}
              </button>
            </div>
          </form>
        </SettingsModalFrame>
      )}

      {/* Edit Denomination Modal */}
      {editingItem && (
        <SettingsModalFrame onClose={() => setEditingItem(null)}>
          <h3 className="mb-1 text-base font-bold text-[var(--text-primary)]">
            Edit Denomination
          </h3>
          <p className="mb-4 text-xs text-[var(--text-muted)]">
            Update name, metal, purity, type, weight, premium, and status
          </p>

          {error && (
            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-[var(--brown)]">Denomination Name *</label>
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Metal</label>
                <select
                  value={editForm.metalId}
                  onChange={(e) => setEditForm({ ...editForm, metalId: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                >
                  {metals.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Purity</label>
                <MetalPurityField
                  metalId={editForm.metalId}
                  metalCode={editMetal?.code}
                  purities={editPurities}
                  value={editForm.purityId}
                  onChange={(id) => setEditForm({ ...editForm, purityId: id })}
                  onPuritiesChange={setEditPurities}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Type</label>
                <select
                  value={editForm.type}
                  onChange={(e) =>
                    setEditForm({ ...editForm, type: e.target.value as "BAR" | "COIN" })
                  }
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="COIN">COIN</option>
                  <option value="BAR">BAR</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Weight (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={editForm.weightGrams}
                  onChange={(e) => setEditForm({ ...editForm, weightGrams: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 font-mono text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[var(--brown)]">Premium (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editForm.premiumAmount}
                  onChange={(e) => setEditForm({ ...editForm, premiumAmount: e.target.value })}
                  className="w-full rounded-lg border border-[var(--gs-border)] bg-white px-3 py-2 font-mono text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="inline-flex items-center gap-2 font-semibold text-[var(--brown)]">
                <input
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                  className="rounded border-[var(--gs-border)]"
                />
                Active in catalogue
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--gs-border)] pt-2">
              <button
                type="button"
                onClick={() => editingItem && void handleDelete(editingItem)}
                disabled={loading}
                className="rounded-lg border border-red-200 px-3.5 py-1.5 font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Delete
              </button>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-lg border border-[var(--gs-border)] px-3.5 py-1.5 font-semibold text-[var(--brown)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-gold rounded-lg px-3.5 py-1.5 font-semibold disabled:opacity-50"
                >
                  {loading ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </div>
          </form>
        </SettingsModalFrame>
      )}
    </div>
  );
}
