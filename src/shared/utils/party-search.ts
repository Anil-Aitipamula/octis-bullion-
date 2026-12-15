export type SearchablePartyOption = {
  id: string;
  name: string;
  phone?: string | null;
  serialNumber?: string | null;
  alias?: string | null;
  city?: string | null;
};

/** Match Gold Shop's live Customer / Party selector ranking (prefix name/phone first). */
export function filterPartyOptions<T extends SearchablePartyOption>(
  options: T[],
  query: string,
  limit = 12,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return options.slice(0, limit);

  const ranked: Array<{ score: number; row: T }> = [];
  for (const row of options) {
    const name = row.name.toLowerCase();
    const phone = (row.phone || "").toLowerCase();
    const alias = (row.alias || "").toLowerCase();
    const serial = (row.serialNumber || "").toLowerCase();
    const city = (row.city || "").toLowerCase();

    if (name.startsWith(q) || phone.startsWith(q)) {
      ranked.push({ score: 0, row });
    } else if (alias.startsWith(q) || serial.startsWith(q)) {
      ranked.push({ score: 1, row });
    } else if (
      name.includes(q) ||
      phone.includes(q) ||
      alias.includes(q) ||
      serial.includes(q) ||
      city.includes(q)
    ) {
      ranked.push({ score: 2, row });
    }
  }

  ranked.sort((a, b) => a.score - b.score || a.row.name.localeCompare(b.row.name));
  return ranked.slice(0, limit).map((item) => item.row);
}

export function formatPartySecondaryLine(row: SearchablePartyOption): string {
  const parts = [row.phone?.trim(), row.serialNumber?.trim(), row.city?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  return parts.join(" · ");
}
