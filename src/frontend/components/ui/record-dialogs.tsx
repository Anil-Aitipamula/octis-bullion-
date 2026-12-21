"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@radix-ui/react-dialog";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Eye, Pencil, Trash2, X } from "lucide-react";

export function RecordAction({
  action,
  label,
  onClick,
  disabled,
}: {
  action: "edit" | "view" | "delete";
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  const Icon = { edit: Pencil, view: Eye, delete: Trash2 }[action];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md disabled:opacity-40 ${action === "delete" ? "text-red-600 hover:bg-red-500/10" : "text-[var(--brown)] hover:bg-[var(--cream-dark)]"}`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

export function RecordDetailsDialog({
  title,
  fields,
  onClose,
}: {
  title: string;
  fields: Array<[string, ReactNode]>;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <DialogContent
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] shadow-2xl"
        >
          <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/25 px-5 py-4">
            <DialogTitle className="font-bold text-[var(--brown)]">
              {title}
            </DialogTitle>
            <DialogPrimitive.Close
              aria-label="Close"
              className="rounded-md p-1.5 hover:bg-[var(--cream-dark)]"
            >
              <X size={16} />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <dl className="grid gap-3 sm:grid-cols-2">
              {fields.map(([label, value], idx) => (
                <div
                  key={`${label}-${idx}`}
                  className="min-w-0 border-t border-[var(--gs-border)] pt-2 first:border-t-0 first:pt-0 sm:[&:nth-child(2)]:border-t-0 sm:[&:nth-child(2)]:pt-0"
                >
                  <dt className="text-xs font-semibold text-[var(--brown-light)]">
                    {label}
                  </dt>
                  <dd className="whitespace-pre-wrap break-words text-sm text-[var(--text-primary)]">
                    {value == null || value === "" ? "—" : value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-shrink-0 justify-end border-t border-[var(--gs-border)] bg-[var(--bg-card)] px-5 py-3">
            <DialogPrimitive.Close
              type="button"
              className="rounded-xl border border-[var(--gs-border)] px-4 py-1.5 text-xs font-bold text-[var(--brown)] hover:bg-[var(--cream-dark)]"
            >
              Close
            </DialogPrimitive.Close>
          </div>
        </DialogContent>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}

export function DeleteRecordDialog({
  record,
  posted,
  draft = !posted,
  onDelete,
  onClose,
}: {
  record: string;
  posted: boolean;
  draft?: boolean;
  onDelete: (reason: string) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <DialogContent className="fixed left-1/2 top-1/2 z-50 max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[var(--gs-border)] bg-[var(--bg-card)] p-5 shadow-2xl">
          <DialogTitle className="flex items-center gap-2 font-bold text-red-600">
            <Trash2 size={16} />
            {posted ? "Delete and reverse" : draft ? "Delete draft" : "Delete"} {record}
          </DialogTitle>
          <DialogPrimitive.Description className="mt-2 text-xs text-[var(--brown-light)]">
            {posted
              ? "This reverses the record’s postings and keeps its audit history."
              : "This removes the record from the register and records the deletion."}
          </DialogPrimitive.Description>
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (pending || !reason.trim()) return;
              setError("");
              startTransition(async () => {
                const result = await onDelete(reason.trim());
                if (result.success) onClose();
                else setError(result.error || "Could not delete the record.");
              });
            }}
          >
            <label className="block space-y-1 text-xs font-semibold">
              <span>Reason</span>
              <textarea
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="input-gold min-h-20"
              />
            </label>
            {error && (
              <p role="alert" className="text-xs text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <DialogPrimitive.Close
                type="button"
                disabled={pending}
                className="rounded-lg border border-[var(--gs-border)] px-3 py-2 text-xs font-semibold"
              >
                Back
              </DialogPrimitive.Close>
              <button
                type="submit"
                disabled={pending || !reason.trim()}
                className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {posted ? "Delete and reverse" : "Delete"}
              </button>
            </div>
          </form>
        </DialogContent>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
