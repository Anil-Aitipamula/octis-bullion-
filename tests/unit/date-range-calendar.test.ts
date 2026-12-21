import { describe, expect, it } from "vitest";
import {
  datesForPeriod,
  inDateRange,
  parseYmd,
  resolveDateRange,
  shopDayEnd,
  shopDayStart,
  toYmd,
} from "@/shared/utils/dates";

describe("Single-date selection & range filtering", () => {
  it("resolves identical dateFrom and dateTo as an active single-day range", () => {
    const resolved = resolveDateRange({
      period: "custom",
      dateFrom: "2026-12-18",
      dateTo: "2026-12-18",
    });

    expect(resolved).toEqual({
      from: "2026-12-18",
      to: "2026-12-18",
    });
  });

  it("resolves explicit single-day params even when period is omitted", () => {
    const resolved = resolveDateRange({
      dateFrom: "2026-12-18",
      dateTo: "2026-12-18",
    });

    expect(resolved.from).toBe("2026-12-18");
    expect(resolved.to).toBe("2026-12-18");
  });

  it("resolves period='today' to the same single IST day for from and to", () => {
    const ref = new Date("2026-12-18T12:00:00+05:30");
    const todayRange = datesForPeriod("today", ref);

    expect(toYmd(todayRange.from)).toBe("2026-12-18");
    expect(toYmd(todayRange.to)).toBe("2026-12-18");

    const resolved = resolveDateRange({ period: "today" });
    expect(resolved.from).toBeTruthy();
    expect(resolved.from).toBe(resolved.to);
  });

  it("includes every IST timestamp on a selected single day in inDateRange", () => {
    const day = "2026-12-18";

    // IST 00:00:00.000 -> UTC 2026-12-17T18:30:00.000Z
    expect(inDateRange("2026-12-17T18:30:00.000Z", day, day)).toBe(true);
    // IST 12:43:23.000 -> UTC 2026-12-18T07:13:23.000Z
    expect(inDateRange("2026-12-18T07:13:23.000Z", day, day)).toBe(true);
    // IST 23:59:59.999 -> UTC 2026-12-18T18:29:59.999Z
    expect(inDateRange("2026-12-18T18:29:59.999Z", day, day)).toBe(true);
    // Plain YYYY-MM-DD and Date instances
    expect(inDateRange("2026-12-18", day, day)).toBe(true);
    expect(inDateRange(new Date("2026-12-18T10:00:00+05:30"), day, day)).toBe(true);
  });

  it("excludes previous and next IST day boundary timestamps for single-day filtering", () => {
    const day = "2026-12-18";

    // IST Dec 17 23:59:59.999 -> UTC 2026-12-17T18:29:59.999Z
    expect(inDateRange("2026-12-17T18:29:59.999Z", day, day)).toBe(false);
    // IST Dec 19 00:00:00.000 -> UTC 2026-12-18T18:30:00.000Z
    expect(inDateRange("2026-12-18T18:30:00.000Z", day, day)).toBe(false);
    expect(inDateRange("2026-12-17", day, day)).toBe(false);
    expect(inDateRange("2026-12-19", day, day)).toBe(false);
  });

  it("builds full IST day bounds for server queries when dateFrom === dateTo", () => {
    const start = shopDayStart("2026-12-18");
    const end = shopDayEnd("2026-12-18");

    expect(start.toISOString()).toBe("2026-12-17T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-18T18:29:59.999Z");
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000 - 1);
  });

  it("round-trips calendar YYYY-MM-DD formatting and parsing", () => {
    const parsed = parseYmd("2026-12-18");
    expect(parsed).not.toBeNull();
    expect(toYmd(parsed!)).toBe("2026-12-18");
  });
});
