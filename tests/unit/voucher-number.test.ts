import {
  formatVoucherNumber,
  isFormattedVoucher,
  maxVoucherSequence,
  nextVoucherSequence,
  voucherYear,
} from "../../src/shared/voucher/parse";
import { VOUCHER_SEQUENCE_START } from "../../src/shared/voucher/prefixes";

describe("Gold Shop voucher numbering", () => {
  it("uses YY from txn date", () => {
    expect(voucherYear("2026-03-15")).toBe("26");
  });

  it("starts at 1001 when series is empty", () => {
    expect(nextVoucherSequence([], "PUR", "26")).toBe(VOUCHER_SEQUENCE_START);
    expect(formatVoucherNumber("PUR", "26", 1001)).toBe("PUR-26-1001");
  });

  it("increments from the highest PREFIX-YY suffix", () => {
    const existing = ["PUR-26-1001", "PUR-26-1005", "SALE-26-1009", "PUR-25-1099"];
    expect(maxVoucherSequence(existing, "PUR", "26")).toBe(1005);
    expect(nextVoucherSequence(existing, "PUR", "26")).toBe(1006);
  });

  it("recognizes formatted vouchers", () => {
    expect(isFormattedVoucher("SALE-26-1001", "SALE")).toBe(true);
    expect(isFormattedVoucher("SAL-123456", "SALE")).toBe(false);
    expect(isFormattedVoucher("PUR-26-1001")).toBe(true);
  });
});
