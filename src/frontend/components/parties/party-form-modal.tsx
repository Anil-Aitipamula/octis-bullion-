"use client";

import { X } from "lucide-react";
import {
  PartyProfileForm,
  partyToForm,
  type PartyFormState,
} from "./party-profile-form";
import {
  CustomerForm,
  customerToForm,
  type CustomerFormState,
} from "./customer-form";

type ModalMode = "party" | "customer";

interface PartyFormModalProps {
  isOpen: boolean;
  mode: ModalMode;
  onClose: () => void;
  onSubmitParty: (form: PartyFormState) => Promise<void> | void;
  onSubmitCustomer: (form: CustomerFormState) => Promise<void> | void;
  record?: Record<string, unknown> | null;
  submitting?: boolean;
  formError?: string | null;
  zIndexClass?: string;
}

export function PartyFormModal({
  isOpen,
  mode,
  onClose,
  onSubmitParty,
  onSubmitCustomer,
  record = null,
  submitting = false,
  formError = null,
  zIndexClass = "z-50",
}: PartyFormModalProps) {
  if (!isOpen) return null;

  const isEdit = !!record?.id;
  const isCustomer = mode === "customer";

  return (
    <div
      className={`modal-backdrop fixed inset-0 ${zIndexClass} flex items-center justify-center p-4`}
      onClick={onClose}
    >
      <div
        className="modal-content flex max-h-[min(95vh,calc(100dvh-2rem))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--gs-border)] bg-[#fefdfb] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--gs-border)] bg-[var(--cream-dark)]/30 p-5">
          <div className="min-w-0 pr-4">
            <h3 className="text-xl font-bold text-[var(--text-primary)]">
              {isCustomer
                ? isEdit
                  ? "Edit Customer"
                  : "Add Customer"
                : isEdit
                  ? "Edit Vendor"
                  : "Add Vendor"}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              {isCustomer
                ? isEdit
                  ? `Update ${String(record?.party_name || record?.name || "")}`
                  : "Create customer for sales"
                : isEdit
                  ? `Update ${String(record?.party_code || record?.serialNumber || "")} — ${String(record?.party_name || record?.name || "")}`
                  : "Create vendor / supplier — Individual or Organisation"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full p-2 hover:bg-[var(--cream)]"
          >
            <X size={20} className="text-[var(--text-primary)]" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {isCustomer ? (
            <CustomerForm
              key={String(record?.id || "new-customer")}
              initialData={isEdit ? customerToForm(record) : {}}
              onSubmit={onSubmitCustomer}
              onCancel={onClose}
              submitting={submitting}
              submitLabel={isEdit ? "Save Customer" : "Create Customer"}
              formError={formError}
            />
          ) : (
            <PartyProfileForm
              key={String(record?.id || "new-party")}
              initialData={isEdit ? partyToForm(record) : {}}
              isEdit={isEdit}
              onSubmit={onSubmitParty}
              onCancel={onClose}
              submitting={submitting}
              submitLabel={isEdit ? "Save Changes" : "Create Vendor"}
              formError={formError}
            />
          )}
        </div>
      </div>
    </div>
  );
}
