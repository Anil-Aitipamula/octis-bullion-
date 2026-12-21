import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";

function runningBalances(opening: string, signedAmounts: string[]) {
  let balance = new Decimal(opening);
  return signedAmounts.map((amount) => {
    balance = balance.plus(amount);
    return balance.toFixed(2);
  });
}

describe("daybook running balance", () => {
  it("adds In and subtracts Out from the opening balance", () => {
    expect(runningBalances("1000.00", ["250.00", "-400.00", "50.00"])).toEqual([
      "1250.00",
      "850.00",
      "900.00",
    ]);
  });
});
