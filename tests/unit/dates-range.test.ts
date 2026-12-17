import { describe, expect, it } from "vitest";
import { businessToday, datesForPeriod, inDateRange, resolveDateRange, shopCalendarDay, shopDayEnd, shopDayKey, shopDayStart } from "../../src/shared/utils/dates";

describe("shop date range", () => {
  it("uses the shop day and its month when UTC is in the previous month", () => {
    const today = businessToday(new Date("2026-11-30T19:00:00Z"));
    expect(today).toBe("2026-12-01");
    expect(datesForPeriod("month", today)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
  });

  it("honours an explicit clear even when the register defaults to today", () => {
    expect(resolveDateRange({}, "today")).toEqual(datesForPeriod("today"));
    expect(resolveDateRange({ period: "custom" }, "today")).toEqual({ from: "", to: "" });
    expect(resolveDateRange({ dateTo: "2026-12-15" }, "today")).toEqual({ from: "", to: "2026-12-15" });
  });

  it("supports ranges picked backwards across months", () => {
    const { from, to } = resolveDateRange({ dateFrom: "2026-12-03", dateTo: "2026-11-29" });
    expect([from, to]).toEqual(["2026-11-29", "2026-12-03"]);
    expect(inDateRange("2026-12-03T18:29:59.999Z", from, to)).toBe(true);
    expect(inDateRange("2026-12-03T18:30:00.000Z", from, to)).toBe(false);
  });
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
