export type ItemNameOption = {
  id: string;
  name: string;
  isActive?: boolean;
};

export function normalizeItemNameLabel(raw: string | null | undefined): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 191);
  if (!cleaned || cleaned === "-" || cleaned === "—") return "";
  return cleaned;
}

export function normalizeItemNameKey(raw: string | null | undefined): string {
  return normalizeItemNameLabel(raw).toLowerCase();
}

export function mergeItemNameOption(
  list: ItemNameOption[],
  option: ItemNameOption,
): ItemNameOption[] {
  const key = normalizeItemNameKey(option.name);
  if (!key) return list;
  const exists = list.some((entry) => normalizeItemNameKey(entry.name) === key);
  const next = exists
    ? list.map((entry) =>
        normalizeItemNameKey(entry.name) === key ? { ...entry, ...option } : entry,
      )
    : [...list, option];
  return next.slice().sort((a, b) => a.name.localeCompare(b.name));
}
