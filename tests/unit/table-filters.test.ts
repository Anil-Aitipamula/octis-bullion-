import { describe, expect, it } from "vitest";
import {
  collectDistinctLabels,
  countActiveFilterValues,
  matchesNumberRange,
  matchesTextFilter,
} from "../../src/shared/utils/table-filters";

describe("shared table filters utilities", () => {
  describe("matchesNumberRange", () => {
    it("matches everything when both min and max are blank", () => {
      expect(matchesNumberRange("125.50", "", "")).toBe(true);
      expect(matchesNumberRange(null, "   ", "")).toBe(true);
      expect(matchesNumberRange(undefined, "", "   ")).toBe(true);
    });

    it("treats nullish values as 0 and rejects non-numeric strings when bounds exist", () => {
      expect(matchesNumberRange(null, "10", "")).toBe(false);
      expect(matchesNumberRange(undefined, "", "100")).toBe(true);
      expect(matchesNumberRange(null, "-5", "0")).toBe(true);
      expect(matchesNumberRange("not-a-number", "1", "5")).toBe(false);
    });

    it("checks inclusive min and max numeric bounds using Decimal precision", () => {
      expect(matchesNumberRange("10.0000", "10", "20")).toBe(true);
      expect(matchesNumberRange(20, "10", "20")).toBe(true);
      expect(matchesNumberRange("9.9999", "10", "20")).toBe(false);
      expect(matchesNumberRange("20.0001", "10", "20")).toBe(false);
      expect(matchesNumberRange("15.25", "10", "")).toBe(true);
      expect(matchesNumberRange("15.25", "", "15.25")).toBe(true);
    });

    it("ignores invalid filter bound strings rather than breaking filtering", () => {
      expect(matchesNumberRange("50", "abc", "")).toBe(true);
      expect(matchesNumberRange("50", "", "xyz")).toBe(true);
    });
  });

  describe("matchesTextFilter", () => {
    it("matches case-insensitively and trims query whitespace", () => {
      expect(matchesTextFilter("Gold 24K Bar", "  24k ")).toBe(true);
      expect(matchesTextFilter("Sridhar Furniture", "SRIDHAR")).toBe(true);
      expect(matchesTextFilter("Sridhar Furniture", "Silver")).toBe(false);
    });

    it("handles empty queries and missing candidates", () => {
      expect(matchesTextFilter(null, "")).toBe(true);
      expect(matchesTextFilter(undefined, "   ")).toBe(true);
      expect(matchesTextFilter(null, "abc")).toBe(false);
      expect(matchesTextFilter("", "abc")).toBe(false);
    });
  });

  describe("collectDistinctLabels", () => {
    it("collects unique non-empty trimmed strings sorted alphabetically", () => {
      const rows = [
        { primary: "  Alpha ", tags: ["Gold", "", null] },
        { primary: "Beta", tags: ["Silver", "Gold"] },
        { primary: "   ", tags: [undefined, "  Bronze  "] },
      ];
      const labels = collectDistinctLabels(rows, (r) => [r.primary, ...r.tags]);
      expect(labels).toEqual(["Alpha", "Beta", "Bronze", "Gold", "Silver"]);
    });

    it("handles single-string picker callbacks", () => {
      const rows = [{ name: "B" }, { name: "A" }, { name: "A" }, { name: null }];
      expect(collectDistinctLabels(rows, (r) => r.name)).toEqual(["A", "B"]);
    });
  });

  describe("countActiveFilterValues", () => {
    it("counts values differing from empty string or explicit defaultValue", () => {
      expect(
        countActiveFilterValues([
          { value: "ALL", defaultValue: "ALL" },
          { value: "", defaultValue: "" },
          { value: "   " },
          { value: "24K", defaultValue: "ALL" },
          { value: "100" },
        ]),
      ).toBe(2);
    });
  });
});
