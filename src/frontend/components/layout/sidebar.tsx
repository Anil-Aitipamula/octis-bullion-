"use client";

import React, { useState } from "react";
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
  X,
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
} from "lucide-react";
import { authClient } from "@/backend/auth/auth-client";

interface SidebarProps {
  user: {
    name: string;
    email: string;
    role: string;
  };
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  match?: string[];
}

function NavLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`flex items-center justify-between px-3 py-2 rounded-xl font-medium text-xs transition-all duration-150 ${
        active
          ? "bg-[#4D2D20] text-white shadow-sm border border-[#7A5035]/60 font-semibold"
          : "text-[#D9CCC1] hover:bg-[#43261B] hover:text-white"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className={active ? "text-[#E4BE85]" : "text-[#A89689]"}>
          <Icon className="w-4 h-4 shrink-0 transition-colors" />
        </span>
        <span className="truncate">{item.label}</span>
      </div>
      {active && <ChevronRight className="w-3.5 h-3.5 text-[#D4A86A] shrink-0" />}
    </Link>
  );
}

function isActivePath(pathname: string, item: NavItem) {
  const bases = [item.href, ...(item.match || [])];
  return bases.some((href) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    if (href === "/reports") {
      return (
        pathname === "/reports" ||
        pathname.startsWith("/reports/") ||
        pathname === "/daybook" ||
        pathname.startsWith("/daybook/") ||
        pathname === "/transactions" ||
        pathname.startsWith("/transactions/")
      );
    }
    if (href === "/settings") {
      return pathname === "/settings" || pathname.startsWith("/settings/");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  });
}

function NavContent({
  user,
  pathname,
  navItems,
  setMobileOpen,
  handleLogout,
  loggingOut,
}: {
  user: SidebarProps["user"];
  pathname: string;
  navItems: NavItem[];
  setMobileOpen: (open: boolean) => void;
  handleLogout: () => void;
  loggingOut: boolean;
}) {
  const settingsActive = isActivePath(pathname, { label: "Settings", href: "/settings", icon: Settings });

  return (
    <div
      className="flex flex-col h-full p-4 select-none"
      style={{
        background: "var(--bg-sidebar)",
        borderRight: "1px solid rgba(255, 255, 255, 0.08)",
      }}
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 mb-2">
        <div className="w-8 h-8 rounded-lg bg-[#C59A58]/20 border border-[#C59A58]/40 flex items-center justify-center text-[#E4BE85] shrink-0">
          <Gem className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-extrabold text-sm text-white tracking-tight flex items-center justify-between">
            <span>Bullion</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#C59A58]/20 text-[#E4BE85] font-mono font-bold">
              INDIA
            </span>
          </div>
          <div className="text-[11px] text-[#A69A8E] truncate">Gold &amp; Silver Trading</div>
        </div>
      </div>

      <Link
        href="/profile"
        onClick={() => setMobileOpen(false)}
        className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/25 border border-white/5 mb-4 hover:bg-black/35 transition-colors"
      >
        <div className="w-7 h-7 rounded-full bg-[#B88B58] text-white flex items-center justify-center font-bold text-xs shadow-inner shrink-0">
          {user.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-white truncate">{user.name}</div>
          <div className="text-[10px] text-[#A69A8E] uppercase tracking-wider font-medium">
            {user.role}
          </div>
        </div>
      </Link>

      <div className="space-y-1 flex-1 overflow-y-auto pr-1">
        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#8F7565]">
          MENU
        </div>
        {navItems.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            active={isActivePath(pathname, item)}
            onNavigate={() => setMobileOpen(false)}
          />
        ))}
      </div>

      <div className="flex-shrink-0 pt-2" style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}>
        <div className="flex items-center gap-1 px-1 py-2">
          <Link
            href="/settings"
            title="Settings"
            onClick={() => setMobileOpen(false)}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-all duration-200 ${
              settingsActive
                ? "bg-[#C59A58]/25 text-[#E8C990] ring-1 ring-[#D4A86A]/40"
                : "text-white/75 hover:text-white hover:bg-white/10"
            }`}
          >
            <Settings className="w-4 h-4" strokeWidth={2} />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Sign out"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/75 hover:text-red-300 hover:bg-red-500/15 border border-transparent hover:border-red-400/25 transition-all duration-200 disabled:opacity-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ user }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const navItems: NavItem[] = [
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
      match: [
        "/daybook",
        "/transactions",
        "/reports/cash-ledger",
        "/reports/bank-ledger",
        "/reports/metal-ledger",
      ],
    },
    { label: "Customers", href: "/customers", icon: Users },
    { label: "Parties", href: "/parties", icon: UserCog, match: ["/counterparties"] },
  ];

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
    <>
      <div className="lg:hidden fixed top-4 left-4 z-50">
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2.5 rounded-xl shadow-lg transition-colors cursor-pointer"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-primary)",
            color: "var(--text-primary)",
          }}
          aria-label="Toggle Navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 animate-fadeIn"
          style={{ background: "var(--bg-overlay)" }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`lg:hidden fixed top-0 left-0 bottom-0 w-72 z-50 transition-transform duration-300 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <NavContent
          user={user}
          pathname={pathname}
          navItems={navItems}
          setMobileOpen={setMobileOpen}
          handleLogout={handleLogout}
          loggingOut={loggingOut}
        />
      </aside>

      <aside className="hidden lg:block w-64 h-screen sticky top-0 shrink-0">
        <NavContent
          user={user}
          pathname={pathname}
          navItems={navItems}
          setMobileOpen={setMobileOpen}
          handleLogout={handleLogout}
          loggingOut={loggingOut}
        />
      </aside>
    </>
  );
}
