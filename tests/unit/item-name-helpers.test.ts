import { describe, expect, it } from "vitest";
import {
  mergeItemNameOption,
  normalizeItemNameKey,
  normalizeItemNameLabel,
} from "../../src/shared/utils/item-name";

describe("global item name helpers", () => {
  it("normalizes whitespace and rejects empty/dash placeholders", () => {
    expect(normalizeItemNameLabel("  Gold   Bangle  ")).toBe("Gold Bangle");
    expect(normalizeItemNameLabel("   ")).toBe("");
    expect(normalizeItemNameLabel("-")).toBe("");
    expect(normalizeItemNameLabel("—")).toBe("");
    expect(normalizeItemNameKey("  Gold   Bangle ")).toBe("gold bangle");
  });

  it("merges and deduplicates item names case-insensitively in alphabetical order", () => {
    const initial = [
      { id: "2", name: "KDM Chain" },
      { id: "1", name: "Bangle" },
    ];
    const added = mergeItemNameOption(initial, { id: "3", name: "Ring" });
    expect(added.map((x) => x.name)).toEqual(["Bangle", "KDM Chain", "Ring"]);

    const deduped = mergeItemNameOption(added, { id: "1", name: "bangle" });
    expect(deduped).toHaveLength(3);
  });
});
