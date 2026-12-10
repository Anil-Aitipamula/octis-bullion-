"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  TrendingDown,
  Package,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  Gem,
  ChevronRight,
  UserCog,
  Users,
  Wallet,
  BookmarkCheck,
  Lock,
  ArrowLeftRight,
  FlaskConical,
  BookOpen,
  PanelLeft,
  PanelLeftClose,
} from "lucide-react";
import { authClient } from "@/backend/auth/auth-client";

type User = {
  name: string;
  email: string;
  role: string;
};

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  match?: string[];
};

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Purchases", href: "/purchases", icon: ShoppingCart },
  { label: "Sales", href: "/sales", icon: TrendingDown },
  { label: "Exchange", href: "/exchanges", icon: ArrowLeftRight },
  { label: "Refine", href: "/refines", icon: FlaskConical },
  { label: "Bookings", href: "/rate-blocks", icon: BookmarkCheck },
  { label: "Payments", href: "/payments", icon: Wallet },
  { label: "Outstanding", href: "/outstanding", icon: BookOpen },
  { label: "Drawer Closing", href: "/cash-closing", icon: Lock },
  { label: "Stock Master", href: "/stock", icon: Package },
  {
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    match: ["/daybook", "/transactions"],
  },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Parties", href: "/parties", icon: UserCog, match: ["/counterparties"] },
];

function titleFromPath(pathname: string) {
  const segment = pathname.split("/").filter(Boolean).pop() || "dashboard";
  return segment
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function isNavActive(pathname: string, item: NavItem) {
  const bases = [item.href, ...(item.match || [])];
  return bases.some((base) => {
    if (base === "/dashboard") return pathname === "/dashboard";
    if (base === "/reports") {
      return (
        pathname === "/reports" ||
        pathname.startsWith("/reports/") ||
        pathname === "/daybook" ||
        pathname.startsWith("/daybook/") ||
        pathname === "/transactions" ||
        pathname.startsWith("/transactions/")
      );
    }
    return pathname === base || pathname.startsWith(`${base}/`);
  });
}

export function AppShell({ user, children }: { user: User; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [clockLabel, setClockLabel] = useState({ date: "", time: "" });

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockLabel({
        date: now.toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          weekday: "short",
          day: "numeric",
          month: "short",
        }),
        time: now.toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
        }),
      });
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  const pageTitle = useMemo(() => titleFromPath(pathname), [pathname]);
  const settingsActive = pathname === "/settings" || pathname.startsWith("/settings/");

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await authClient.signOut();
      router.push("/login");
      router.refresh();
    } catch (err) {
      console.error("Logout failed:", err);
      setLoggingOut(false);
    }
  };

  return (
    <div className="relative flex h-screen overflow-hidden bg-[var(--cream)]">
      {/* Sidebar */}
      <aside
        className={`
          sidebar-shell fixed inset-y-0 left-0 z-50 flex flex-col
          transform transition-all duration-300 ease-in-out
          md:relative md:translate-x-0
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
          ${isCollapsed ? "w-[72px]" : "w-[260px]"}
        `}
      >
        <button
          type="button"
          onClick={() => setIsCollapsed((v) => !v)}
          className="hidden md:flex absolute -right-3 top-[72px] z-50 w-7 h-7 items-center justify-center rounded-full bg-[var(--bg-card)] border border-[var(--gs-border)] shadow-lg hover:shadow-xl hover:scale-105 hover:bg-[var(--cream)] transition-all duration-200"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <PanelLeft size={14} className="text-[var(--text-primary)]" />
          ) : (
            <PanelLeftClose size={14} className="text-[var(--text-primary)]" />
          )}
        </button>

        <div
          className={`flex items-center gap-3 px-5 h-16 border-b border-white/10 flex-shrink-0 ${
            isCollapsed ? "justify-center px-2" : ""
          }`}
        >
          <div className="w-9 h-9 rounded-xl flex-shrink-0 flex items-center justify-center icon-gradient-gold ring-1 ring-[#d4a96a]/30">
            <Gem size={18} color="white" strokeWidth={2} />
          </div>
          {!isCollapsed && (
            <div className="overflow-hidden whitespace-nowrap">
              <h1 className="text-white font-semibold text-[15px] leading-tight tracking-tight">
                Bullion
              </h1>
              <p className="text-[10px] text-[#d4a96a] truncate mt-0.5 font-medium">
                Inventory System
              </p>
            </div>
          )}
        </div>

        <Link
          href="/profile"
          className={`sidebar-user-pill flex items-center gap-2.5 mx-3 mt-3 mb-2 p-2.5 rounded-xl hover:bg-black/30 transition-colors ${
            isCollapsed ? "justify-center mx-2 px-2" : ""
          }`}
        >
          <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-white ring-2 ring-[#d4a96a]/30 icon-gradient-gold">
            {user.name.charAt(0).toUpperCase()}
          </div>
          {!isCollapsed && (
            <div className="overflow-hidden whitespace-nowrap min-w-0">
              <p className="text-white text-sm font-semibold truncate">{user.name}</p>
              <p className="text-[11px] text-[#d4a96a]/90 uppercase truncate">{user.role}</p>
            </div>
          )}
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 py-2 scrollbar-hide">
          {!isCollapsed && (
            <p className="sidebar-menu-label px-3 mb-2 text-[10px] font-semibold uppercase tracking-widest">
              Menu
            </p>
          )}
          <div className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isCollapsed ? item.label : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={`
                    group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium
                    transition-all duration-200
                    ${isCollapsed ? "justify-center px-0 mx-0" : ""}
                    ${
                      active
                        ? "sidebar-nav-active text-white font-semibold"
                        : "text-white/85 hover:text-white hover:bg-white/10 border border-transparent"
                    }
                  `}
                >
                  <div className="relative flex-shrink-0">
                    {active && !isCollapsed && (
                      <div className="absolute -left-[15px] top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#d4a96a] shadow-[0_0_10px_rgba(212,169,106,0.7)]" />
                    )}
                    <div
                      className={`flex items-center justify-center w-8 h-8 rounded-lg transition-all duration-200 ${
                        active
                          ? "bg-[var(--gs-primary)]/25 ring-1 ring-[#d4a96a]/40"
                          : "group-hover:bg-white/10"
                      }`}
                    >
                      <Icon
                        size={17}
                        className={`transition-colors ${
                          active
                            ? "text-[#e8c990]"
                            : "text-white/80 group-hover:text-white"
                        }`}
                        strokeWidth={active ? 2.25 : 2}
                      />
                    </div>
                  </div>
                  {!isCollapsed && (
                    <>
                      <span className="truncate">{item.label}</span>
                      {active && (
                        <ChevronRight size={13} className="ml-auto text-[#d4a96a]/70" />
                      )}
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        </nav>

        <div
          className={`flex-shrink-0 border-t border-white/10 px-3 py-2 ${
            isCollapsed ? "flex justify-center" : ""
          }`}
        >
          <div className={`flex items-center gap-1 ${isCollapsed ? "flex-col" : ""}`}>
            <Link
              href="/settings"
              title="Settings"
              onClick={() => setSidebarOpen(false)}
              className={`
                flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-all duration-200
                ${
                  settingsActive
                    ? "bg-[var(--gs-primary)]/25 text-[#e8c990] ring-1 ring-[#d4a96a]/40"
                    : "text-white/75 hover:text-white hover:bg-white/10"
                }
              `}
            >
              <Settings size={16} strokeWidth={2} />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sign out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/75 hover:text-red-300 hover:bg-red-500/15 border border-transparent hover:border-red-400/25 transition-all duration-200 disabled:opacity-50 cursor-pointer"
            >
              <LogOut size={16} strokeWidth={2} />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-md md:hidden transition-opacity duration-300"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col overflow-hidden min-w-0 main-content-bg">
        <header className="header-glass flex items-center justify-between h-[3.75rem] px-4 lg:px-5 flex-shrink-0 sticky top-0 z-30 overflow-visible">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="md:hidden p-2 -ml-1 rounded-xl hover:bg-[var(--cream-dark)]/80 text-[var(--text-primary)] transition-colors"
            >
              <Menu size={20} />
            </button>

            <nav className="hidden sm:flex items-center gap-1.5 text-[13px] min-w-0">
              <Link
                href="/dashboard"
                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <LayoutDashboard size={14} />
              </Link>
              <ChevronRight size={12} className="text-[var(--text-muted)] flex-shrink-0" />
              <span className="font-semibold text-[var(--text-primary)] truncate">{pageTitle}</span>
            </nav>
            <h2 className="sm:hidden font-semibold text-[var(--text-primary)] text-base truncate">
              {pageTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="relative">
              <Link
                href="/profile"
                className="flex items-center gap-2 p-1 rounded-xl hover:bg-[var(--cream-dark)]/80 transition-colors"
                title={user.email}
              >
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-sm ring-2 ring-[var(--gs-primary)]/20 icon-gradient-gold">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              </Link>
            </div>
            <div
              className="text-right hidden md:block pl-2 border-l border-[var(--gs-border)]"
              suppressHydrationWarning
            >
              <p className="text-[11px] font-semibold text-[var(--text-primary)]">
                {clockLabel.date || "\u00a0"}
              </p>
              <p className="text-[10px] text-[var(--text-tertiary)]">{clockLabel.time || "\u00a0"}</p>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-3 py-3 lg:px-5 lg:py-4">
          <div className="max-w-7xl mx-auto animate-fadeIn">{children}</div>
        </main>
      </div>
    </div>
  );
}
