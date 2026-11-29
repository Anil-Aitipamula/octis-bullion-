import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { sequelize, Counterparty, Metal, Purity, Payment, Sale, StockMovement, BankLedger, User } from "../../src/lib/db";
import { createPurchase, postPurchase, cancelPurchase } from "../../src/lib/services/purchase-service";
import { createSale, postSale, cancelSale } from "../../src/lib/services/sale-service";
import { createLoan, updateLoanStage, listLoanHistory } from "../../src/lib/services/loan-service";
import { getCurrentStock } from "../../src/lib/services/stock-service";
import { createPayment, getPartyOutstanding, transitionCheque } from "../../src/lib/services/payment-service";
import { saveBankAccount, listBankAccounts } from "../../src/lib/services/bank-account-service";
import { convertEstimate, createOperationalRecord, fulfilOrder, recordHistory, updateOperationalRecord } from "../../src/lib/services/operational-record-service";
import { LoanStageHistory } from "../../src/lib/db/models/LoanStageHistory";
import { OperationalRecord } from "../../src/lib/db/models/OperationalRecord";

describe("workflow hardening", () => {
  let admin: User;
  let staff: User | null;
  let party: Counterparty;
  let gold: Metal;
  let purity: Purity;
  let purchaseId = "";
  const saleIds: string[] = [];
  const paymentIds: string[] = [];
  const recordIds: string[] = [];
  let loanId = "";
  let bankId = "";

  beforeAll(async () => {
    await sequelize.authenticate();
    const [db] = await sequelize.query("SELECT DATABASE() AS db");
    expect((db as Array<{ db: string }>)[0].db).toBe("bullion_test_db");
    admin = (await User.findOne({ where: { role: "ADMIN" } }))!;
    staff = await User.findOne({ where: { role: "STAFF" } });
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    purity = (await Purity.findOne({ where: { metalId: gold.id, label: "24K" } }))!;
    party = await Counterparty.create({ name: `Workflow ${Date.now()}`, type: "BOTH", isActive: true, openingDebit: "0.00", openingCredit: "0.00" });
    const purchase = await createPurchase(admin.id, "ADMIN", {
      invoiceNumber: `PUR-WF-${Date.now()}`, date: new Date(), supplierName: party.name, counterpartyId: party.id,
      metalId: gold.id, purityId: purity.id, weightGrams: "10.0000", ratePerGram: "1000", paymentMode: "CASH",
    });
    await postPurchase(admin.id, "ADMIN", purchase.id);
    purchaseId = purchase.id;
  });

  afterAll(async () => {
    for (const id of saleIds) {
      const sale = await Sale.findByPk(id);
      if (sale?.status === "POSTED") await cancelSale(admin.id, "ADMIN", id, "workflow cleanup");
    }
    for (const id of paymentIds) {
      const payment = await Payment.findByPk(id);
      if (payment?.status === "POSTED") await transitionCheque(admin.id, id, "BOUNCED").catch(() => undefined);
    }
    if (purchaseId) await cancelPurchase(admin.id, "ADMIN", purchaseId, "workflow cleanup");
    await sequelize.query("DELETE FROM operational_link WHERE recordId IN (:ids)", { replacements: { ids: recordIds.length ? recordIds : ["none"] } });
    await sequelize.query("DELETE FROM operational_event WHERE recordId IN (:ids)", { replacements: { ids: recordIds.length ? recordIds : ["none"] } });
    if (recordIds.length) await OperationalRecord.destroy({ where: { id: recordIds } });
    if (loanId) {
      await LoanStageHistory.destroy({ where: { loanId } });
      await sequelize.query("DELETE FROM loan WHERE id = :id", { replacements: { id: loanId } });
    }
    if (paymentIds.length) {
      await sequelize.query("DELETE FROM cheque_event WHERE payment_id IN (:ids)", { replacements: { ids: paymentIds } });
      await BankLedger.destroy({ where: { paymentId: paymentIds } });
      await Payment.destroy({ where: { id: paymentIds } });
    }
    if (bankId) {
      await BankLedger.destroy({ where: { bankAccountId: bankId } });
      await sequelize.query("DELETE FROM bank_account WHERE id = :id", { replacements: { id: bankId } });
    }
    if (saleIds.length) await Sale.destroy({ where: { id: saleIds } });
    await party.destroy();
  });

  it("keeps every loan stage and does not post money or stock", async () => {
    const beforePayments = await Payment.count();
    const beforeStock = await StockMovement.count();
    const loan = await createLoan(admin.id, { counterpartyId: party.id, date: new Date(), itemDescription: "Chain", grossWeight: "12", loanAmount: "50000", interestNote: "note only" });
    loanId = loan.id;
    await updateLoanStage(admin.id, loan.id, "RETURNED");
    await updateLoanStage(admin.id, loan.id, "TRANSFERRED", "Other book");
    const history = await listLoanHistory(loan.id);
    expect(history.map((row) => row.newStage)).toEqual(["OPEN", "RETURNED", "TRANSFERRED"]);
    expect(history[2].previousStage).toBe("RETURNED");
    expect(history[2].actionDetail).toBe("Other book");
    await loan.reload();
    expect(loan.stage).toBe("TRANSFERRED");
    await expect(updateLoanStage(admin.id, loan.id, "TRANSFERRED")).rejects.toThrow(/already at that stage/);
    expect(await Payment.count()).toBe(beforePayments);
    expect(await StockMovement.count()).toBe(beforeStock);
  });

  it("edits a register without posting and blocks staff cancellation", async () => {
    const before = await StockMovement.count();
    const actorId = staff?.id || admin.id;
    const row = await createOperationalRecord(actorId, { kind: "service", date: new Date().toISOString().slice(0, 10), title: "Polish", partyName: party.name, counterpartyId: party.id, status: "RECEIVED" });
    recordIds.push(row.id);
    await updateOperationalRecord(actorId, "STAFF", row.id, { kind: "service", date: new Date().toISOString().slice(0, 10), title: "Polish and rhodium", status: "IN_PROGRESS" });
    await expect(updateOperationalRecord(actorId, "STAFF", row.id, { kind: "service", date: new Date().toISOString().slice(0, 10), title: "Polish", status: "CANCELLED" })).rejects.toThrow(/not authorized/);
    await updateOperationalRecord(admin.id, "ADMIN", row.id, { kind: "service", date: new Date().toISOString().slice(0, 10), title: "Polish", status: "CANCELLED" });
    const history = await recordHistory(row.id);
    expect(history.map((item) => item.action)).toEqual(["CREATE", "STATUS", "STATUS"]);
    expect(await StockMovement.count()).toBe(before);
    expect(await getPartyOutstanding(party.id)).toBeTruthy();
  });

  it("converts an estimate once into a draft sale and leaves stock alone", async () => {
    const before = await getCurrentStock(gold.id, purity.id);
    const estimate = await createOperationalRecord(admin.id, {
      kind: "estimate", date: new Date().toISOString().slice(0, 10), counterpartyId: party.id, partyName: party.name,
      metalId: gold.id, purityId: purity.id, weight: "1.0000", ratePerGram: "1000", amount: "1000.00", title: "Bangle",
    });
    recordIds.push(estimate.id);
    const converted = await convertEstimate(admin.id, estimate.id);
    saleIds.push(converted.saleId);
    const sale = await Sale.findByPk(converted.saleId);
    expect(sale?.status).toBe("DRAFT");
    expect(sale?.counterpartyId).toBe(party.id);
    await estimate.reload();
    expect(estimate.status).toBe("CONVERTED");
    expect(estimate.linkedSaleId).toBe(converted.saleId);
    await expect(convertEstimate(admin.id, estimate.id)).rejects.toThrow(/already linked/);
    expect((await getCurrentStock(gold.id, purity.id)).toFixed(4)).toBe(before.toFixed(4));
  });

  it("fulfils an order in parts from posted sales and restores the remainder when a sale is cancelled", async () => {
    const order = await createOperationalRecord(admin.id, {
      kind: "order", date: new Date().toISOString().slice(0, 10), counterpartyId: party.id, partyName: party.name,
      metalId: gold.id, purityId: purity.id, weight: "3.0000", ratePerGram: "1000", amount: "3000.00", title: "Order",
    });
    recordIds.push(order.id);
    const movements = await StockMovement.count();
    await order.reload();
    expect(await StockMovement.count()).toBe(movements);
    async function posted(weight: string) {
      const sale = await createSale(admin.id, "ADMIN", {
        invoiceNumber: `WF-${Date.now()}-${weight}`, date: new Date(), buyerName: party.name, counterpartyId: party.id, paymentMode: "CASH",
        items: [{ metalId: gold.id, purityId: purity.id, weightGrams: weight, ratePerGram: "1000" }],
      });
      await postSale(admin.id, "ADMIN", sale.id);
      saleIds.push(sale.id);
      return sale;
    }
    const first = await posted("1.0000");
    const second = await posted("2.0000");
    await fulfilOrder(admin.id, order.id, first.id, "1.0000");
    await order.reload();
    expect(order.status).toBe("PARTIAL");
    expect(new Decimal(order.fulfilledWeight || 0).toFixed(4)).toBe("1.0000");
    await expect(fulfilOrder(admin.id, order.id, first.id, "1.0000")).rejects.toThrow(/already fulfilling/);
    await fulfilOrder(admin.id, order.id, second.id, "2.0000");
    await order.reload();
    expect(order.status).toBe("FULFILLED");
    await cancelSale(admin.id, "ADMIN", second.id, "customer returned");
    await order.reload();
    expect(order.status).toBe("PARTIAL");
    expect(new Decimal(order.fulfilledWeight || 0).toFixed(4)).toBe("1.0000");
  });

  it("clears a cheque without a second payment and bounces it once", async () => {
    const bank = await saveBankAccount({ accountName: "Workflow", bankName: "Test Bank", accountReference: `WF-${Date.now()}`, openingBalance: "100.00", isActive: true });
    bankId = bank.id;
    const before = await getPartyOutstanding(party.id);
    const beforeCount = await Payment.count({ where: { counterpartyId: party.id, paymentMode: "CHEQUE" } });
    const payment = await createPayment({ type: "PAYMENT_RECEIVED", counterpartyId: party.id, amount: "75.00", paymentMode: "CHEQUE", bankAccountId: bank.id, createdById: admin.id, referenceNumber: `CHQ-${Date.now()}` });
    paymentIds.push(payment.id);
    expect(payment.chequeStatus).toBe("RECEIVED");
    await transitionCheque(admin.id, payment.id, "PENDING_CLEARANCE");
    await transitionCheque(admin.id, payment.id, "CLEARED");
    await payment.reload();
    expect(payment.status).toBe("POSTED");
    expect(payment.chequeStatus).toBe("CLEARED");
    expect(await Payment.count({ where: { counterpartyId: party.id, paymentMode: "CHEQUE" } })).toBe(beforeCount + 1);
    const cleared = (await listBankAccounts(true)).find((account) => account.id === bank.id);
    expect(cleared?.currentBalance).toBe("175.00");
    expect((await getPartyOutstanding(party.id)).netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("-75.00");
    await expect(transitionCheque(admin.id, payment.id, "CLEARED")).rejects.toThrow(/Cannot move/);
    await transitionCheque(admin.id, payment.id, "BOUNCED");
    await payment.reload();
    expect(payment.status).toBe("CANCELLED");
    expect(payment.chequeStatus).toBe("BOUNCED");
    const restored = (await listBankAccounts(true)).find((account) => account.id === bank.id);
    expect(restored?.currentBalance).toBe("100.00");
    expect((await getPartyOutstanding(party.id)).netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("0.00");
    await expect(transitionCheque(admin.id, payment.id, "BOUNCED")).rejects.toThrow(/Cannot move/);
    const [events] = await sequelize.query("SELECT new_state FROM cheque_event WHERE payment_id = :id ORDER BY sort_key ASC, created_at ASC", { replacements: { id: payment.id } });
    expect((events as Array<{ new_state: string }>).map((row) => row.new_state)).toEqual(["RECEIVED", "PENDING_CLEARANCE", "CLEARED", "BOUNCED"]);
  });
});
