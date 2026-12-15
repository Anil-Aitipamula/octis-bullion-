import { describe, expect, it } from "vitest";
import { inDateRange, shopCalendarDay, shopDayEnd, shopDayKey, shopDayStart } from "../../src/shared/utils/dates";

describe("shop date range", () => {
  it("keeps an India evening timestamp on that shop day", () => {
    const evening = new Date("2026-12-15T18:30:00+05:30");
    expect(evening.toISOString().slice(0, 10)).toBe("2026-12-15");
    expect(shopCalendarDay(evening)).toBe("2026-12-15");
    expect(shopDayKey(evening.toISOString())).toBe("2026-12-15");
    expect(inDateRange(evening.toISOString(), "2026-12-15", "2026-12-15")).toBe(true);
  });

  it("keeps a shop-midnight timestamp on that shop day even when UTC is the previous day", () => {
    const midnight = new Date("2026-12-15T00:30:00+05:30");
    expect(midnight.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(shopDayKey(midnight.toISOString())).toBe("2026-12-15");
    expect(inDateRange(midnight.toISOString(), "2026-12-15", "2026-12-15")).toBe(true);
    expect(inDateRange(midnight.toISOString(), "2026-12-14", "2026-12-14")).toBe(false);
  });

  it("bounds a shop day from 00:00 IST through 23:59 IST", () => {
    const start = shopDayStart("2026-12-15");
    const end = shopDayEnd("2026-12-15");
    expect(start.toISOString()).toBe("2026-12-14T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-15T18:29:59.999Z");
    const justAfter = new Date("2026-12-15T18:30:00.000Z");
    expect(justAfter >= start && justAfter <= end).toBe(false);
    expect(shopCalendarDay(justAfter)).toBe("2026-12-16");
  });
});
