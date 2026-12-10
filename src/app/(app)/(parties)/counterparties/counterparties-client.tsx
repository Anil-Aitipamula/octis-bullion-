"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  Users,
  Truck,
  ShoppingBag,
  Edit2,
  Trash2,
  RotateCcw,
  UserRound,
  Building2,
} from "lucide-react";
import {
  createCounterpartyAction,
  updateCounterpartyAction,
  createCustomerAction,
  updateCustomerAction,
  toggleCounterpartyActiveAction,
} from "@/backend/actions/counterparty-actions";
import { PartyFormModal } from "@/frontend/components/parties/party-form-modal";
import type { PartyFormState } from "@/frontend/components/parties/party-profile-form";
import type { CustomerFormState } from "@/frontend/components/parties/customer-form";
import { isCustomerTradeRole } from "@/shared/party/party-types";

interface PartyRow {
  id: string;
  name: string;
  party_name?: string;
  party_code?: string | null;
  serialNumber?: string | null;
  mobile?: string | null;
  phone?: string | null;
  types?: string[];
  type?: string;
  partyKind?: string | null;
  vendor_code?: string | null;
  vendor_context?: { vendor_code?: string | null; tags?: string[] } | null;
  tags?: string[];
  isActive?: boolean;
  active?: boolean;
  [key: string]: unknown;
}

const VIEW_TABS = [
  { id: "", label: "All", icon: Users },
  { id: "CUSTOMER", label: "Customers", icon: ShoppingBag },
  { id: "PARTY", label: "Vendors", icon: Truck },
] as const;

function KindBadge({ kind }: { kind?: string | null }) {
  const isOrg = kind === "ORGANISATION";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
        isOrg ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-700"
      }`}
    >
      {isOrg ? <Building2 size={10} /> : <UserRound size={10} />}
      {isOrg ? "Organisation" : "Individual"}
    </span>
  );
}

function RoleBadge({ type, vendorType }: { type?: string; vendorType?: string | null }) {
  const role = String(vendorType || "").toUpperCase();
  if (role === "OWNER") {
    return (
      <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
        Owner
      </span>
    );
  }
  if (role === "PARTNER") {
    return (
      <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase bg-violet-100 text-violet-800">
        Partner
      </span>
    );
  }
  const isCustomer = type === "CUSTOMER";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
        isCustomer ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"
      }`}
    >
      {isCustomer ? "Customer" : "Vendor"}
    </span>
  );
}

export function CounterpartiesClient({
  initialCounterparties,
  userRole,
  directoryMode = "all",
  detailBasePath,
}: {
  initialCounterparties: PartyRow[];
  userRole: string;
  directoryMode?: "all" | "customers" | "parties";
  detailBasePath?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = userRole === "ADMIN";
  const [parties, setParties] = useState(initialCounterparties);
  const [search, setSearch] = useState("");
  const [activeView, setActiveView] = useState<"" | "CUSTOMER" | "PARTY">(
    directoryMode === "customers" ? "CUSTOMER" : directoryMode === "parties" ? "PARTY" : "",
  );
  const [listStatus, setListStatus] = useState<"active" | "deleted">("active");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"party" | "customer">(
    directoryMode === "customers" ? "customer" : "party",
  );
  const [editRecord, setEditRecord] = useState<PartyRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const listPath =
    directoryMode === "customers"
      ? "/customers"
      : directoryMode === "parties"
        ? "/parties"
        : "/counterparties";

  // Sale / Purchase / Exchange "Add new" → ?add=customer|party
  useEffect(() => {
    const add = searchParams.get("add");
    if (add !== "customer" && add !== "party") return;
    if (!isAdmin) return;
    if (directoryMode === "customers" && add !== "customer") return;
    if (directoryMode === "parties" && add !== "party") return;
    setEditRecord(null);
    setModalMode(add === "customer" ? "customer" : "party");
    setFormError(null);
    setModalOpen(true);
    setActiveView(add === "customer" ? "CUSTOMER" : "PARTY");
    // Drop the query so closing/reopening the page does not re-trigger the modal.
    router.replace(listPath, { scroll: false });
  }, [searchParams, isAdmin, router, directoryMode, listPath]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      const active = p.active !== false && p.isActive !== false;
      if (listStatus === "active" && !active) return false;
      if (listStatus === "deleted" && active) return false;
      const customer = isCustomerTradeRole(p.type, p.types);
      if (activeView === "CUSTOMER" && !customer) return false;
      if (activeView === "PARTY" && customer) return false;
      if (!q) return true;
      const hay = [
        p.party_name,
        p.name,
        p.party_code,
        p.serialNumber,
        p.mobile,
        p.phone,
        p.vendor_code,
        p.partyKind,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [parties, search, activeView, listStatus]);

  function openAddCustomer() {
    if (!isAdmin) return;
    setEditRecord(null);
    setModalMode("customer");
    setFormError(null);
    setModalOpen(true);
  }

  function openAddParty() {
    if (!isAdmin) return;
    setEditRecord(null);
    setModalMode("party");
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(row: PartyRow) {
    if (!isAdmin) return;
    setEditRecord(row);
    setModalMode(isCustomerTradeRole(row.type, row.types) ? "customer" : "party");
    setFormError(null);
    setModalOpen(true);
  }

  function upsertLocal(saved: PartyRow) {
    setParties((prev) => {
      const idx = prev.findIndex((p) => p.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...prev[idx], ...saved };
        return next;
      }
      return [...prev, saved];
    });
  }

  function handlePartySubmit(form: PartyFormState) {
    if (!isAdmin) return;
    setFormError(null);
    startTransition(async () => {
      const payload = {
        ...form,
        mobile: form.mobile || null,
        email: form.email || null,
        pan_number: form.pan_number || null,
        gst_number: form.gst_number || null,
        address: form.address || null,
        city: form.city || null,
        bank_name: form.bank_name || null,
        bank_account: form.bank_account || null,
        bank_ifsc: form.bank_ifsc || null,
        bank_branch: form.bank_branch || null,
        notes: form.notes || null,
        whatsapp: form.whatsapp || null,
        vendor_code: form.vendor_code || null,
        vendor_type: form.vendor_type || "VENDOR",
        tags: form.tags || [],
        types: ["SUPPLIER"] as ["SUPPLIER"],
        openingDebit: form.openingDebit || null,
        openingCredit: form.openingCredit || null,
        openingBalanceDate: form.openingBalanceDate || null,
      };
      const res = editRecord
        ? await updateCounterpartyAction(editRecord.id, payload)
        : await createCounterpartyAction(payload);
      if (!res.success) {
        setFormError(res.error || "Failed to save vendor");
        return;
      }
      setMessage(editRecord ? "Vendor updated" : "Vendor created");
      setModalOpen(false);
      setEditRecord(null);
      if (res.data) upsertLocal(res.data as unknown as PartyRow);
      router.refresh();
    });
  }

  function handleCustomerSubmit(form: CustomerFormState) {
    if (!isAdmin) return;
    setFormError(null);
    startTransition(async () => {
      const payload = {
        ...form,
        email: form.email || null,
        city: form.city || null,
        address: form.address || null,
        aadhaar: form.aadhaar || null,
        pan_number: form.pan_number || null,
        dateOfBirth: form.dateOfBirth || null,
        anniversaryDate: form.anniversaryDate || null,
        notes: form.notes || null,
        types: ["CUSTOMER"] as ["CUSTOMER"],
        openingDebit: form.openingDebit || null,
        openingCredit: form.openingCredit || null,
        openingBalanceDate: form.openingBalanceDate || null,
      };
      const res = editRecord
        ? await updateCustomerAction(editRecord.id, payload)
        : await createCustomerAction(payload);
      if (!res.success) {
        setFormError(res.error || "Failed to save customer");
        return;
      }
      setMessage(editRecord ? "Customer updated" : "Customer created");
      setModalOpen(false);
      setEditRecord(null);
      if (res.data) upsertLocal(res.data as unknown as PartyRow);
      router.refresh();
    });
  }

  function handleDelete(row: PartyRow) {
    if (!isAdmin) return;
    const label = row.party_name || row.name;
    const kind = isCustomerTradeRole(row.type, row.types) ? "customer" : "party";
    if (!confirm(`Move "${label}" to Deleted? You can restore it later.`)) return;
    setDeletingId(row.id);
    startTransition(async () => {
      const res = await toggleCounterpartyActiveAction(row.id, false);
      setDeletingId(null);
      if (!res.success) {
        setMessage(res.error || `Failed to delete ${kind}`);
        return;
      }
      setMessage("Moved to Deleted");
      setParties((prev) =>
        prev.map((p) =>
          p.id === row.id ? { ...p, isActive: false, active: false } : p
        )
      );
      router.refresh();
    });
  }

  function handleRestore(row: PartyRow) {
    if (!isAdmin) return;
    setDeletingId(row.id);
    startTransition(async () => {
      const res = await toggleCounterpartyActiveAction(row.id, true);
      setDeletingId(null);
      if (!res.success) {
        setMessage(res.error || "Failed to restore");
        return;
      }
      setMessage("Restored");
      setParties((prev) =>
        prev.map((p) =>
          p.id === row.id ? { ...p, isActive: true, active: true } : p
        )
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {message && (
        <div className="flex items-center justify-between rounded-lg border border-[var(--gs-border)] bg-[var(--cream)] px-3 py-2 text-sm text-[var(--brown)]">
          <span>{message}</span>
          <button type="button" className="text-xs font-semibold" onClick={() => setMessage(null)}>
            Dismiss
          </button>
        </div>
      )}

      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          {directoryMode !== "parties" && (
            <button
              type="button"
              onClick={openAddCustomer}
              className="btn-gold inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
            >
              <ShoppingBag size={14} /> Add Customer
            </button>
          )}
          {directoryMode !== "customers" && (
            <button
              type="button"
              onClick={openAddParty}
              className="btn-gold inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
            >
              <Plus size={14} /> Add Vendor
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: "active", label: "Active" },
          { key: "deleted", label: "Deleted" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setListStatus(tab.key as "active" | "deleted")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              listStatus === tab.key
                ? "bg-[var(--brown)] text-[var(--cream-dark)]"
                : "bg-[var(--cream-dark)] text-[var(--brown)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {directoryMode === "all" && (
        <div className="flex flex-wrap gap-2">
          {VIEW_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id || "all"}
              type="button"
              onClick={() => setActiveView(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                activeView === id
                  ? "bg-[var(--gs-primary)] text-white"
                  : "border border-[var(--gs-border)] text-[var(--brown)]"
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="relative max-w-md">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, mobile, code…"
          className="input-gold h-10 pl-9"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-[var(--gs-border)] bg-[var(--bg-card)]">
        <div className="flex items-center justify-between border-b border-[var(--gs-border)] px-4 py-3">
          <h2 className="text-sm font-bold text-[var(--brown)]">
            {listStatus === "deleted" ? "Deleted records" : "Directory"}
          </h2>
          <span className="rounded-full bg-[var(--cream-dark)] px-2 py-0.5 text-[10px] font-bold text-[var(--brown)]">
            Showing {filtered.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="table-gold w-full text-sm">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Code</th>
                <th className="px-3 py-2 text-left font-semibold">Name</th>
                <th className="px-3 py-2 text-left font-semibold">Role</th>
                <th className="px-3 py-2 text-left font-semibold">Type</th>
                <th className="px-3 py-2 text-left font-semibold">Mobile</th>
                <th className="px-3 py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--text-muted)]">
                    No records found. Add a customer or vendor to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const inactive = p.active === false || p.isActive === false;
                  const trade = p.type || p.types?.[0];
                  return (
                    <tr
                      key={p.id}
                      className={`border-t border-[var(--border-primary)] hover:bg-[var(--cream)]/60 ${
                        inactive ? "opacity-60" : ""
                      }`}
                    >
                      <td className={`px-3 py-2 font-mono text-xs ${inactive ? "line-through" : ""}`}>
                        {p.party_code || p.serialNumber || "—"}
                      </td>
                      <td className={`px-3 py-2 font-medium ${inactive ? "line-through" : ""}`}>
                        {detailBasePath && !inactive ? (
                          <Link
                            href={`${detailBasePath}/${p.id}`}
                            className="hover:text-[var(--gs-primary)] hover:underline"
                          >
                            {p.party_name || p.name}
                          </Link>
                        ) : (
                          p.party_name || p.name
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <RoleBadge
                          type={trade}
                          vendorType={
                            (p.vendor_type as string | null | undefined) ||
                            (p.vendorType as string | null | undefined)
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <KindBadge kind={p.partyKind} />
                      </td>
                      <td className="px-3 py-2">{p.mobile || p.phone || "—"}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          {isAdmin && !inactive && (
                            <button
                              type="button"
                              title="Edit"
                              onClick={() => openEdit(p)}
                              className="rounded p-1.5 text-[var(--brown)] hover:bg-[var(--cream-dark)]"
                            >
                              <Edit2 size={16} />
                            </button>
                          )}
                          {isAdmin &&
                            (!inactive ? (
                              <button
                                type="button"
                                title="Move to Deleted"
                                disabled={deletingId === p.id || pending}
                                onClick={() => handleDelete(p)}
                                className="rounded p-1.5 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 size={16} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                title="Restore"
                                disabled={deletingId === p.id || pending}
                                onClick={() => handleRestore(p)}
                                className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                              >
                                <RotateCcw size={16} />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PartyFormModal
        isOpen={modalOpen}
        mode={modalMode}
        onClose={() => {
          setModalOpen(false);
          setEditRecord(null);
          setFormError(null);
        }}
        onSubmitParty={handlePartySubmit}
        onSubmitCustomer={handleCustomerSubmit}
        record={editRecord}
        submitting={pending}
        formError={formError}
      />
    </div>
  );
}
