"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Filter, Search, RotateCcw } from "lucide-react";
import { PeriodFilter } from "@/frontend/components/ui/period-filter";
import { formatDateRangeLabel } from "@/frontend/components/ui/date-range-calendar";
import { useUrlDateRange } from "@/frontend/hooks/use-url-date-range";

interface FilterProps {
  metals?: Array<{ id: string; name: string; code: string }>;
  purities?: Array<{ id: string; label: string; metalId: string }>;
  showStatus?: boolean;
  showMetalPurity?: boolean;
  showSearch?: boolean;
  searchPlaceholder?: string;
}

export function ReportFilters(props: FilterProps) {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4 text-xs text-[var(--brown-light)]">
          Loading filters…
        </div>
      }
    >
      <ReportFiltersInner {...props} />
    </Suspense>
  );
}

function ReportFiltersInner({
  metals = [],
  purities = [],
  showStatus = true,
  showMetalPurity = true,
  showSearch = true,
  searchPlaceholder = "Search by invoice, counterparty, notes...",
}: FilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { dateFrom, dateTo, period, setPeriod, pushDates } = useUrlDateRange();

  const [metalId, setMetalId] = useState(searchParams.get("metalId") ?? "");
  const [purityId, setPurityId] = useState(searchParams.get("purityId") ?? "");
  const [status, setStatus] = useState(searchParams.get("status") ?? "ALL");
  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  const filteredPurities = metalId
    ? purities.filter((p) => p.metalId === metalId)
    : purities;

  const applyFilters = (next?: {
    metalId?: string;
    purityId?: string;
    status?: string;
    search?: string;
  }) => {
    const nextMetal = next?.metalId ?? metalId;
    const nextPurity = next?.purityId ?? purityId;
    const nextStatus = next?.status ?? status;
    const nextSearch = next?.search ?? search;
    const params = new URLSearchParams();

    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    if (period) params.set("period", period);
    if (nextMetal) params.set("metalId", nextMetal);
    if (nextPurity) params.set("purityId", nextPurity);
    if (nextStatus && nextStatus !== "ALL") params.set("status", nextStatus);
    if (nextSearch && nextSearch.trim()) params.set("search", nextSearch.trim());

    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
    router.refresh();
  };

  const handleApply = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    applyFilters();
  };

  const handleReset = () => {
    setMetalId("");
    setPurityId("");
    setStatus("ALL");
    setSearch("");
    router.push(pathname);
  };

  return (
    <form
      onSubmit={handleApply}
      className="space-y-4 rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-4"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--gs-border)] pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--brown)]">
            <Filter className="h-3.5 w-3.5 text-[var(--gs-primary)]" />
            <span>Filters</span>
          </div>
          <PeriodFilter
            period={period}
            onPeriodChange={setPeriod}
            from={dateFrom}
            to={dateTo}
            onRangeChange={(from, to) => pushDates(from, to, "custom")}
          />
          {(dateFrom || dateTo) && (
            <span className="text-[11px] font-medium text-[var(--brown-light)]">
              {formatDateRangeLabel(dateFrom, dateTo)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-[var(--brown)] transition-colors hover:bg-[var(--cream)]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
          <button
            type="submit"
            className="btn-gold cursor-pointer rounded-xl px-5 py-2 text-xs font-bold text-white shadow-sm"
            style={{ background: "#6b3a2a" }}
          >
            Generate Report
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6">
        {showMetalPurity && (
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-[var(--brown-light)]">
              Metal
            </label>
            <select
              value={metalId}
              onChange={(e) => {
                const nextMetal = e.target.value;
                setMetalId(nextMetal);
                setPurityId("");
                applyFilters({ metalId: nextMetal, purityId: "" });
              }}
              className="input-gold text-xs"
            >
              <option value="">All Metals</option>
              {metals.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {showMetalPurity && (
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-[var(--brown-light)]">
              Purity
            </label>
            <select
              value={purityId}
              onChange={(e) => {
                const nextPurity = e.target.value;
                setPurityId(nextPurity);
                applyFilters({ purityId: nextPurity });
              }}
              className="input-gold text-xs"
            >
              <option value="">All Purities</option>
              {filteredPurities.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {showStatus && (
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-[var(--brown-light)]">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="input-gold text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="POSTED">POSTED (Active)</option>
              <option value="DRAFT">DRAFT</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
        )}

        {showSearch && (
          <div className={showStatus ? "sm:col-span-2 md:col-span-1" : "sm:col-span-2"}>
            <label className="mb-1 block text-[11px] font-bold uppercase text-[var(--brown-light)]">
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--brown-light)]" />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-gold text-xs"
                style={{ paddingLeft: "2rem" }}
              />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
