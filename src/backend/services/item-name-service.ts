import { ItemName } from "@/backend/db";
import { ensureItemNameSchema } from "@/backend/db/ensure-item-name";
import {
  normalizeItemNameKey,
  normalizeItemNameLabel,
  type ItemNameOption,
} from "@/shared/utils/item-name";

export type { ItemNameOption };
export { normalizeItemNameLabel, normalizeItemNameKey };

/** List all saved global item names alphabetically for trade dropdowns. */
export async function listItemNames(activeOnly = true): Promise<ItemNameOption[]> {
  await ensureItemNameSchema();
  const rows = await ItemName.findAll({
    where: activeOnly ? { isActive: true } : undefined,
    order: [["name", "ASC"]],
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: Boolean(row.isActive),
  }));
}

/**
 * Find or create a global Item Name by case-insensitive normalized key.
 * Safe against concurrent saves; reactivates previously deactivated names.
 */
export async function ensureItemName(
  rawName: string,
  actorId?: string | null,
): Promise<ItemNameOption | null> {
  const clean = normalizeItemNameLabel(rawName);
  if (!clean) return null;
  const normalizedName = normalizeItemNameKey(clean);

  await ensureItemNameSchema();

  const existing = await ItemName.findOne({ where: { normalizedName } });
  if (existing) {
    if (!existing.isActive) {
      existing.isActive = true;
      await existing.save();
    }
    return { id: existing.id, name: existing.name, isActive: Boolean(existing.isActive) };
  }

  try {
    const created = await ItemName.create({
      name: clean,
      normalizedName,
      isActive: true,
      createdById: actorId || null,
    });
    return { id: created.id, name: created.name, isActive: Boolean(created.isActive) };
  } catch {
    const raceRow = await ItemName.findOne({ where: { normalizedName } });
    if (raceRow) {
      if (!raceRow.isActive) {
        raceRow.isActive = true;
        await raceRow.save();
      }
      return { id: raceRow.id, name: raceRow.name, isActive: Boolean(raceRow.isActive) };
    }
    throw new Error(`Could not save item name "${clean}".`);
  }
}

/** Hide a saved item name from trade dropdowns. Existing invoices keep the stored name. */
export async function deactivateItemName(rawName: string): Promise<ItemNameOption | null> {
  const clean = normalizeItemNameLabel(rawName);
  if (!clean) return null;
  const normalizedName = normalizeItemNameKey(clean);

  await ensureItemNameSchema();

  const existing = await ItemName.findOne({ where: { normalizedName } });
  if (!existing) return null;
  if (existing.isActive) {
    existing.isActive = false;
    await existing.save();
  }
  return { id: existing.id, name: existing.name, isActive: false };
}

/**
 * Best-effort batch ensure for item names submitted on transactions
 * (Sale, Purchase, Exchange, Refine, Denomination) so saved names always
 * appear in dropdowns next time without holding main-transaction row locks.
 */
export async function syncSavedItemNames(
  names: Array<string | null | undefined>,
  actorId?: string | null,
): Promise<void> {
  const unique = new Map<string, string>();
  for (const raw of names) {
    const clean = normalizeItemNameLabel(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!unique.has(key)) unique.set(key, clean);
  }
  if (unique.size === 0) return;

  for (const clean of unique.values()) {
    await ensureItemName(clean, actorId);
  }
}
