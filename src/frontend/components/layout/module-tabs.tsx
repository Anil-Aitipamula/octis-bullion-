"use client";

import React, { useEffect, useRef, useState } from "react";

export type ModuleReport = {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  href?: string;
};

export type ModuleTab = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  href?: string;
  reports?: ModuleReport[];
};

type TabsProps = {
  tabs: ModuleTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  activeSubTab?: string;
  onSubTabChange?: (moduleId: string, reportId: string) => void;
};

function ReportChipRow({
  reports,
  activeSubTab,
  moduleId,
  onSubTabChange,
  className = "",
}: {
  reports?: ModuleReport[];
  activeSubTab?: string;
  moduleId: string;
  onSubTabChange?: (moduleId: string, reportId: string) => void;
  className?: string;
}) {
  if (!reports?.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {reports.map((report) => {
        const isReportActive = activeSubTab === report.id;
        const ReportIcon = report.icon;
        return (
          <button
            key={report.id}
            type="button"
            onClick={() => onSubTabChange?.(moduleId, report.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-all ${
              isReportActive
                ? "border-[var(--gs-border)] bg-[var(--cream-dark)] text-[var(--brown)]"
                : "border-[var(--gs-border)] bg-[var(--bg-card)] text-[var(--brown-light)] hover:bg-[var(--cream)] hover:text-[var(--brown)]"
            }`}
          >
            {ReportIcon ? <ReportIcon size={11} className="h-2.5 w-2.5" /> : null}
            <span>{report.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Gold Shop–style desktop icon tabs (header actions), with hover report menus. */
export function DesktopModuleTabs({
  tabs,
  activeTab,
  onTabChange,
  activeSubTab,
  onSubTabChange,
}: TabsProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openMenu = (id: string) => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpenId(id);
  };

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpenId(null), 120);
  };

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenId(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="hidden items-center gap-2 rounded-2xl border border-[var(--gs-border)] bg-[var(--cream)]/50 p-1.5 shadow-sm transition-all md:flex">
      {tabs.map(({ id, label, icon: Icon, reports }) => {
        const isActive = activeTab === id;

        if (reports?.length) {
          const isOpen = openId === id;
          return (
            <div
              key={id}
              className="relative"
              onMouseEnter={() => openMenu(id)}
              onMouseLeave={scheduleClose}
            >
              <button
                type="button"
                title={label}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                onClick={() => {
                  if (isOpen) {
                    setOpenId(null);
                    return;
                  }
                  openMenu(id);
                  if (!isActive) onTabChange(id);
                }}
                className="relative flex flex-col items-center justify-center"
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all duration-300 ${
                    isActive
                      ? "scale-105 bg-[var(--gs-primary)] text-white shadow-md"
                      : "text-[var(--text-tertiary)] hover:scale-105 hover:bg-[var(--cream-dark)]/60 hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon size={20} strokeWidth={isActive ? 2.5 : 2} className="h-5 w-5" />
                </div>
              </button>
              {isOpen ? (
                <div className="absolute left-1/2 top-full z-[60] w-56 -translate-x-1/2 pt-2">
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-1.5 shadow-lg">
                    {reports.map((report) => {
                      const ReportIcon = report.icon;
                      const isSubActive = activeSubTab === report.id;
                      return (
                        <button
                          key={report.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSubTabChange?.(id, report.id);
                            setOpenId(null);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                            isSubActive
                              ? "bg-[var(--cream-dark)] text-[var(--brown)]"
                              : "text-[var(--text-primary)] hover:bg-[var(--cream)]"
                          }`}
                        >
                          {ReportIcon ? (
                            <ReportIcon
                              size={14}
                              className="h-3.5 w-3.5 shrink-0 text-[var(--brown)]/80"
                            />
                          ) : null}
                          <span className="truncate">{report.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          );
        }

        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              setOpenId(null);
              onTabChange(id);
            }}
            className="group relative flex flex-col items-center justify-center"
            title={label}
          >
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all duration-300 ${
                isActive
                  ? "scale-105 bg-[var(--gs-primary)] text-white shadow-md"
                  : "text-[var(--text-tertiary)] hover:scale-105 hover:bg-[var(--cream-dark)]/60 hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={20} strokeWidth={isActive ? 2.5 : 2} className="h-5 w-5" />
            </div>
            <span className="pointer-events-none absolute -bottom-10 z-20 translate-y-1 whitespace-nowrap rounded-lg border border-[var(--gs-border)] bg-[var(--bg-card)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-primary)] opacity-0 shadow-sm transition-all group-hover:translate-y-0 group-hover:opacity-100">
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Gold Shop–style mobile horizontal chip tabs + report chips. */
export function MobileModuleTabs({
  tabs,
  activeTab,
  onTabChange,
  activeSubTab,
  onSubTabChange,
}: TabsProps) {
  const activeTabConfig = tabs.find((t) => t.id === activeTab);

  return (
    <div className="flex flex-col gap-3 pb-2 md:hidden">
      <div className="flex gap-3 overflow-x-auto scrollbar-hide">
        {tabs.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                isActive
                  ? "bg-[var(--gs-primary)] text-white"
                  : "border border-[var(--gs-border)] bg-[var(--cream)] text-[var(--text-tertiary)]"
              }`}
            >
              <Icon size={14} className="h-3.5 w-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {activeTabConfig?.reports ? (
        <ReportChipRow
          reports={activeTabConfig.reports}
          activeSubTab={activeSubTab}
          moduleId={activeTab}
          onSubTabChange={onSubTabChange}
          className="border-t border-[var(--gs-border)] pt-3"
        />
      ) : null}
    </div>
  );
}
