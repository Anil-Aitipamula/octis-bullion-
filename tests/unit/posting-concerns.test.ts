import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import {
  sequelize,
  Counterparty,
  Metal,
  Purity,
  Payment,
  Purchase,
  Sale,
  SaleItem,
  StockMovement,
  StockAdjustment,
  BankAccount,
  BankLedger,
  RateBlock,
  RateBlockFulfillment,
  Loan,
  User,
} from "../../src/backend/db";
import { saveExchange, postExchange, cancelExchange } from "../../src/backend/services/exchange-service";
import { createPurchase, postPurchase, cancelPurchase } from "../../src/backend/services/purchase-service";
import { createSale, postSale, cancelSale } from "../../src/backend/services/sale-service";
import { createRateBlock, fulfillRateBlock, cancelRateBlock } from "../../src/backend/services/rate-block-service";
import { createLoan, updateLoanStage } from "../../src/backend/services/loan-service";
import { recordStockClosing, postStockClosingAdjustment } from "../../src/backend/services/stock-closing-service";
import { cancelAdjustment } from "../../src/backend/services/adjustment-service";
import { getCurrentStock } from "../../src/backend/services/stock-service";
import { createPayment, cancelPayment, getPartyOutstanding } from "../../src/backend/services/payment-service";
import { listBankAccounts } from "../../src/backend/services/bank-account-service";
import { listOutstandingMaster } from "../../src/backend/services/outstanding-service";
import { createOperationalRecord } from "../../src/backend/services/operational-record-service";

describe("posting concerns", () => {
  let user: User;
  let party: Counterparty;
  let gold: Metal;
  let silver: Metal;
  let goldPurity: Purity;
  let silverPurity: Purity;
  const purchaseIds: string[] = [];
  const saleIds: string[] = [];
  const exchangeIds: string[] = [];
  const paymentIds: string[] = [];
  let blockId = "";
  let loanId = "";
  let closingId = "";
  let adjustmentId = "";
  let bankId = "";

  beforeAll(async () => {
    await sequelize.authenticate();
    user = (await User.findOne({ where: { role: "ADMIN" } }))!;
    gold = (await Metal.findOne({ where: { code: "GOLD" } }))!;
    silver = (await Metal.findOne({ where: { code: "SILVER" } }))!;
    goldPurity = (await Purity.findOne({ where: { metalId: gold.id, label: "24K" } }))!;
    silverPurity = (await Purity.findOne({ where: { metalId: silver.id } }))!;
    party = await Counterparty.create({
      name: `Concern Party ${Date.now()}`,
      type: "BOTH",
      isActive: true,
      openingDebit: "0.00",
      openingCredit: "0.00",
    });
    const stock = await createPurchase(user.id, "ADMIN", {
      invoiceNumber: `PUR-CONCERN-${Date.now()}`,
      date: new Date(),
      supplierName: party.name,
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: goldPurity.id,
      weightGrams: "5.0000",
      ratePerGram: "1000",
      paymentMode: "CASH",
    });
    await postPurchase(user.id, "ADMIN", stock.id);
    purchaseIds.push(stock.id);
  });

  afterAll(async () => {
    for (const id of saleIds) {
      const sale = await Sale.findByPk(id);
      if (sale?.status === "POSTED") await cancelSale(user.id, "ADMIN", id, "Concern test reversal");
    }
    for (const id of exchangeIds) {
      const row = await sequelize.query(`SELECT status FROM exchange_entry WHERE id = :id`, { replacements: { id } });
      const status = (row[0] as Array<{ status: string }>)[0]?.status;
      if (status === "POSTED") await cancelExchange(user.id, "ADMIN", id, "Concern test reversal");
    }
    if (adjustmentId) {
      const adjustment = await StockAdjustment.findByPk(adjustmentId);
      if (adjustment?.status === "POSTED") await cancelAdjustment(user.id, "ADMIN", adjustmentId, "Concern test reversal");
    }
    for (const id of paymentIds) {
      const payment = await Payment.findByPk(id);
      if (payment?.status === "POSTED") await cancelPayment(id, user.id, "Concern test reversal");
    }
    for (const id of purchaseIds) {
      const row = await Purchase.findByPk(id);
      if (row?.status === "POSTED") await cancelPurchase(user.id, "ADMIN", id, "Concern test reversal");
    }
    if (blockId) {
      const block = await RateBlock.findByPk(blockId);
      if (block?.status === "ACTIVE") await cancelRateBlock(user.id, "ADMIN", blockId, "Concern test reversal");
      await RateBlockFulfillment.destroy({ where: { rateBlockId: blockId } });
      await RateBlock.destroy({ where: { id: blockId } });
    }
    if (saleIds.length) {
      await StockMovement.destroy({ where: { saleId: saleIds } });
      await SaleItem.destroy({ where: { saleId: saleIds } });
      await Sale.destroy({ where: { id: saleIds } });
    }
    if (exchangeIds.length) {
      await sequelize.query(`DELETE FROM payment WHERE reference_number IN (:refs)`, { replacements: { refs: exchangeIds.map((id) => `EX-${id}`) } });
      await StockMovement.destroy({ where: { exchangeId: exchangeIds } });
      await sequelize.query(`DELETE FROM exchange_item WHERE exchangeId IN (:ids)`, { replacements: { ids: exchangeIds } });
      await sequelize.query(`DELETE FROM exchange_entry WHERE id IN (:ids)`, { replacements: { ids: exchangeIds } });
    }
    if (purchaseIds.length) {
      await StockMovement.destroy({ where: { purchaseId: purchaseIds } });
      await Purchase.destroy({ where: { id: purchaseIds } });
    }
    if (paymentIds.length) await Payment.destroy({ where: { id: paymentIds } });
    if (loanId) await Loan.destroy({ where: { id: loanId } });
    if (closingId) await sequelize.query(`DELETE FROM stock_closing WHERE id = :id`, { replacements: { id: closingId } });
    if (bankId) {
      await BankLedger.destroy({ where: { bankAccountId: bankId } });
      await BankAccount.destroy({ where: { id: bankId } });
    }
    await Counterparty.destroy({ where: { id: party.id } });
  });

  it("reverses mixed-metal exchange stock and cash once, without changing party metal", async () => {
    const before = await getPartyOutstanding(party.id);
    const beforeMaster = (await listOutstandingMaster({})).rows.find((row) => row.id === party.id);
    const saved = await saveExchange(user.id, "ADMIN", {
      voucherNumber: `EX-CONCERN-${Date.now()}`,
      date: new Date(),
      metalId: gold.id,
      purityId: goldPurity.id,
      counterpartyId: party.id,
      partyName: party.name,
      mode: "EXCHANGE",
      purchaseReceipt: "40.00",
      sellReceipt: "15.00",
      items: [
        { itemName: "Gold", metalId: gold.id, purityId: goldPurity.id, grossWeight: "10.0000", fineWeight: "1.2500" },
        { itemName: "Silver", metalId: silver.id, purityId: silverPurity.id, grossWeight: "8.0000", fineWeight: "2.5000" },
      ],
    });
    exchangeIds.push(saved.id);
    await postExchange(user.id, "ADMIN", saved.id);

    const posted = await StockMovement.findAll({ where: { exchangeId: saved.id, movementType: "EXCHANGE_RECEIPT" } });
    expect(posted.map((row) => `${row.metalId}:${new Decimal(row.weightGrams).toFixed(4)}`).sort()).toEqual([
      `${gold.id}:1.2500`,
      `${silver.id}:2.5000`,
    ].sort());
    const [cashRows] = await sequelize.query(
      `SELECT type, amount, status, payment_mode AS mode FROM payment WHERE reference_number = :reference`,
      { replacements: { reference: `EX-${saved.id}` } }
    );
    expect((cashRows as Array<{ type: string; amount: string; status: string; mode: string }>).map((row) => `${row.type}:${new Decimal(row.amount).toFixed(2)}:${row.status}:${row.mode}`).sort()).toEqual([
      "PAYMENT_MADE:40.00:POSTED:CASH",
      "PAYMENT_RECEIVED:15.00:POSTED:CASH",
    ]);
    const afterPost = await getPartyOutstanding(party.id);
    expect(afterPost.netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("25.00");

    await cancelExchange(user.id, "ADMIN", saved.id, "Reverse mixed exchange");
    const net = await StockMovement.sum("weightGrams", { where: { exchangeId: saved.id } });
    expect(new Decimal(net || 0).toFixed(4)).toBe("0.0000");
    const [cancelledCash] = await sequelize.query(
      `SELECT status FROM payment WHERE reference_number = :reference`,
      { replacements: { reference: `EX-${saved.id}` } }
    );
    expect((cancelledCash as Array<{ status: string }>).every((row) => row.status === "CANCELLED")).toBe(true);
    const afterCancel = await getPartyOutstanding(party.id);
    expect(afterCancel.netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("0.00");
    const afterMaster = (await listOutstandingMaster({})).rows.find((row) => row.id === party.id);
    expect(afterMaster?.gold).toBe(beforeMaster?.gold);
    expect(afterMaster?.silver).toBe(beforeMaster?.silver);

    const cancelMoves = await StockMovement.count({ where: { exchangeId: saved.id, movementType: ["EXCHANGE_RECEIPT_CANCEL", "EXCHANGE_ISSUE_CANCEL"] } });
    await expect(cancelExchange(user.id, "ADMIN", saved.id, "Reverse mixed exchange again")).rejects.toThrow(/Only a posted exchange/);
    expect(await StockMovement.count({ where: { exchangeId: saved.id, movementType: ["EXCHANGE_RECEIPT_CANCEL", "EXCHANGE_ISSUE_CANCEL"] } })).toBe(cancelMoves);
  });

  it("posts sale stock from the sale weight, not the stored calculated weight", async () => {
    const sale = await createSale(user.id, "ADMIN", {
      invoiceNumber: `SAL-WT-${Date.now()}`,
      date: new Date(),
      buyerName: party.name,
      counterpartyId: party.id,
      paymentMode: "CASH",
      items: [{
        itemName: "Weight check",
        metalId: gold.id,
        purityId: goldPurity.id,
        weightGrams: "1.0000",
        ratePerGram: "1000",
        calculatedWeight: "9.0000",
        quantity: "2",
        unit: "pc",
        tdsAmount: "5",
      }],
    });
    saleIds.push(sale.id);
    expect(new Decimal(sale.weightGrams).toFixed(4)).toBe("1.0000");
    expect(new Decimal(sale.totalAmount).toFixed(2)).toBe("1000.00");
    const item = await SaleItem.findOne({ where: { saleId: sale.id } });
    expect(new Decimal(item?.calculatedWeight || 0).toFixed(4)).toBe("9.0000");
    await postSale(user.id, "ADMIN", sale.id);
    const movement = await StockMovement.findOne({ where: { saleId: sale.id, movementType: "SALE" } });
    expect(new Decimal(movement?.weightGrams || 0).toFixed(4)).toBe("-1.0000");
  });

  it("keeps booking remainder correct after one of two fulfilments is cancelled", async () => {
    const block = await createRateBlock(user.id, "ADMIN", {
      counterpartyId: party.id,
      metalId: gold.id,
      purityId: goldPurity.id,
      blockedWeightGrams: "3.0000",
      blockedRatePerGram: "1000",
      origin: "Counter",
      bookingSide: "SALE",
    });
    blockId = block.id;
    const first = await createSale(user.id, "ADMIN", {
      invoiceNumber: `SAL-BK1-${Date.now()}`,
      date: new Date(),
      buyerName: party.name,
      counterpartyId: party.id,
      paymentMode: "CASH",
      items: [{ metalId: gold.id, purityId: goldPurity.id, weightGrams: "1.0000", ratePerGram: "1000" }],
    });
    const second = await createSale(user.id, "ADMIN", {
      invoiceNumber: `SAL-BK2-${Date.now()}`,
      date: new Date(),
      buyerName: party.name,
      counterpartyId: party.id,
      paymentMode: "CASH",
      items: [{ metalId: gold.id, purityId: goldPurity.id, weightGrams: "2.0000", ratePerGram: "1000" }],
    });
    saleIds.push(first.id, second.id);
    await postSale(user.id, "ADMIN", first.id);
    await postSale(user.id, "ADMIN", second.id);
    await fulfillRateBlock(user.id, "ADMIN", block.id, first.id);
    await fulfillRateBlock(user.id, "ADMIN", block.id, second.id);
    const full = await RateBlock.findByPk(block.id);
    expect(new Decimal(full?.fulfilledWeightGrams || 0).toFixed(4)).toBe("3.0000");
    expect(full?.status).toBe("FULFILLED");

    await cancelSale(user.id, "ADMIN", first.id, "Cancel one fulfilment");
    const partial = await RateBlock.findByPk(block.id);
    expect(new Decimal(partial?.fulfilledWeightGrams || 0).toFixed(4)).toBe("2.0000");
    expect(partial?.status).toBe("ACTIVE");
    expect(new Decimal(partial?.blockedWeightGrams || 0).minus(partial?.fulfilledWeightGrams || 0).toFixed(4)).toBe("1.0000");
    const links = await RateBlockFulfillment.findAll({ where: { rateBlockId: block.id } });
    expect(links.find((row) => row.saleId === first.id)?.status).toBe("REVERSED");
    expect(links.find((row) => row.saleId === second.id)?.status).toBe("ACTIVE");
    await expect(fulfillRateBlock(user.id, "ADMIN", block.id, first.id)).rejects.toThrow(/already fulfilled|CANCELLED|cannot be/);
  });

  it("does not post money or stock when a loan is returned or transferred", async () => {
    const paymentsBefore = await Payment.count();
    const movementsBefore = await StockMovement.count();
    const loan = await createLoan(user.id, {
      counterpartyId: party.id,
      date: new Date(),
      loanAmount: "5000",
      pawnNumber: "PW-1",
      interestNote: "2 percent, not calculated",
    });
    loanId = loan.id;
    await updateLoanStage(user.id, loan.id, "RETURNED");
    await updateLoanStage(user.id, loan.id, "TRANSFERRED", "Moved to another book");
    const saved = await Loan.findByPk(loan.id);
    expect(saved?.stage).toBe("TRANSFERRED");
    expect(saved?.status).toBe("OPEN");
    expect(await Payment.count()).toBe(paymentsBefore);
    expect(await StockMovement.count()).toBe(movementsBefore);
    const balance = await getPartyOutstanding(party.id);
    const again = await getPartyOutstanding(party.id);
    expect(again.netOutstanding.toFixed(2)).toBe(balance.netOutstanding.toFixed(2));
  });

  it("posts a stock-closing difference once and shows it in current stock", async () => {
    const before = await getCurrentStock(silver.id, silverPurity.id);
    const closing = await recordStockClosing(user.id, {
      closingDate: "2026-11-30",
      metalId: silver.id,
      purityId: silverPurity.id,
      physicalWeight: before.plus("0.5000").toFixed(4),
      notes: "Concern count",
    });
    closingId = closing.id;
    expect(new Decimal(closing.differenceWeight).toFixed(4)).toBe("0.5000");
    const posted = await postStockClosingAdjustment(user.id, "ADMIN", closing.id);
    adjustmentId = posted.adjustmentId || "";
    const after = await getCurrentStock(silver.id, silverPurity.id);
    expect(after.minus(before).toFixed(4)).toBe("0.5000");
    expect(await StockMovement.count({ where: { adjustmentId } })).toBe(1);
    expect(await StockAdjustment.count({ where: { reason: `Stock closing difference ${closing.id}` } })).toBe(1);
    await expect(postStockClosingAdjustment(user.id, "ADMIN", closing.id)).rejects.toThrow(/already posted/);
    expect(await StockAdjustment.count({ where: { reason: `Stock closing difference ${closing.id}` } })).toBe(1);
    await expect(postStockClosingAdjustment(user.id, "STAFF", closing.id)).rejects.toThrow(/not authorized/);
  });

  it("reverses a cancelled bank receipt in party outstanding and the bank ledger", async () => {
    const [columns] = await sequelize.query(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payment' AND column_name = 'bank_account_id'`);
    if ((columns as unknown[]).length === 0) {
      await sequelize.query(`ALTER TABLE payment ADD COLUMN bank_account_id VARCHAR(191) NULL`);
    }
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS bank_account (
        id VARCHAR(191) NOT NULL PRIMARY KEY,
        account_name VARCHAR(191) NOT NULL,
        bank_name VARCHAR(191) NOT NULL,
        account_reference VARCHAR(64) NOT NULL UNIQUE,
        opening_balance DECIMAL(16,2) NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL
      )
    `);
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS bank_ledger (
        id VARCHAR(191) NOT NULL PRIMARY KEY,
        bank_account_id VARCHAR(191) NOT NULL,
        payment_id VARCHAR(191) NOT NULL,
        entry_type ENUM('POSTING','REVERSAL') NOT NULL,
        direction ENUM('CREDIT','DEBIT') NOT NULL,
        amount DECIMAL(16,2) NOT NULL,
        entry_date DATETIME NOT NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY bank_ledger_payment (payment_id, entry_type)
      )
    `);
    const account = await BankAccount.create({
      accountName: `Concern ${Date.now()}`,
      bankName: "Test Bank",
      accountReference: `TB${Date.now()}`,
      openingBalance: "100.00",
    });
    bankId = account.id;
    const before = await getPartyOutstanding(party.id);
    const payment = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: party.id,
      amount: "75.00",
      paymentMode: "BANK_TRANSFER",
      bankAccountId: account.id,
      referenceNumber: `UTR-${Date.now()}`,
      createdById: user.id,
    });
    paymentIds.push(payment.id);
    const received = await getPartyOutstanding(party.id);
    expect(before.netOutstanding.minus(received.netOutstanding).toFixed(2)).toBe("75.00");
    const during = (await listBankAccounts(true)).find((row) => row.id === account.id);
    expect(during?.currentBalance).toBe("175.00");

    await cancelPayment(payment.id, user.id, "Bank receipt reversed");
    const restored = await getPartyOutstanding(party.id);
    expect(restored.netOutstanding.minus(before.netOutstanding).toFixed(2)).toBe("0.00");
    const ledger = await BankLedger.findAll({ where: { paymentId: payment.id }, order: [["entryType", "ASC"]] });
    expect(ledger.map((row) => `${row.entryType}:${row.direction}:${new Decimal(row.amount).toFixed(2)}`)).toEqual([
      "POSTING:CREDIT:75.00",
      "REVERSAL:DEBIT:75.00",
    ]);
    const after = (await listBankAccounts(true)).find((row) => row.id === account.id);
    expect(after?.currentBalance).toBe("100.00");
    await expect(cancelPayment(payment.id, user.id, "Bank receipt reversed again")).rejects.toThrow(/already cancelled/);
  });

  it("does not post stock or money from an operational register", async () => {
    const paymentsBefore = await Payment.count();
    const movementsBefore = await StockMovement.count();
    await createOperationalRecord(user.id, {
      kind: "order",
      date: "2026-11-30",
      partyName: party.name,
      title: "Chain",
      weight: "2",
      amount: "1000",
    });
    expect(await Payment.count()).toBe(paymentsBefore);
    expect(await StockMovement.count()).toBe(movementsBefore);
  });
});
