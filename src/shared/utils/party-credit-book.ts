export type PartyCreditBook = "CUSTOMER" | "VENDOR";
export type PartySelectionSide = "customer" | "party" | "";

export function inferSelectionSide(opts: {
  partyId?: string | null;
  customers?: Array<{ id: string }>;
  parties?: Array<{ id: string }>;
}): PartySelectionSide {
  const id = opts.partyId || "";
  if (!id) return "";
  const inCustomers = Boolean(opts.customers?.some((row) => row.id === id));
  const inParties = Boolean(opts.parties?.some((row) => row.id === id));
  if (inCustomers && !inParties) return "customer";
  if (inParties && !inCustomers) return "party";
  return "";
}

export function resolvePartyCreditBook(opts: {
  partyId?: string | null;
  selectedSide?: PartySelectionSide;
  customers?: Array<{ id: string }>;
  parties?: Array<{ id: string }>;
  partyType?: string | null;
  requestedBook?: PartyCreditBook;
  fallbackBook?: PartyCreditBook;
}): PartyCreditBook {
  if (opts.partyType === "CUSTOMER") return "CUSTOMER";
  if (opts.partyType === "SUPPLIER") return "VENDOR";

  const inferred = inferSelectionSide({
    partyId: opts.partyId,
    customers: opts.customers,
    parties: opts.parties,
  });
  const side = inferred || opts.selectedSide || "";
  if (side === "customer") return "CUSTOMER";
  if (side === "party") return "VENDOR";

  return opts.requestedBook || opts.fallbackBook || "CUSTOMER";
}

export function partyCreditLabels(book: PartyCreditBook) {
  return book === "CUSTOMER"
    ? {
        creditLabel: "Store credit",
        excessLabel: "Excess → Store credit",
      }
    : {
        creditLabel: "Vendor credit",
        excessLabel: "Excess → Vendor credit",
      };
}
