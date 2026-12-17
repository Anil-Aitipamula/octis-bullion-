"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Settings dialog shell: portals to document.body so page chrome / tables
 * cannot paint through a transparent overlay, and clicks hit the form.
 * Soft veil (no blur) — enough to separate layers without a heavy dim.
 */
export function SettingsModalFrame({
  children,
  onClose,
  maxWidthClassName = "max-w-md",
}: {
  children: ReactNode;
  onClose?: () => void;
  maxWidthClassName?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(36, 28, 22, 0.35)" }}
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`relative max-h-[min(92vh,calc(100dvh-2rem))] w-full ${maxWidthClassName} overflow-y-auto rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] p-6 shadow-2xl`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
