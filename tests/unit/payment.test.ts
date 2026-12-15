import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import Decimal from "decimal.js";
import {
  sequelize,
  AuditLog,
  BankAccount,
  BankLedger,
  Counterparty,
  Payment,
  Purchase,
  Sale,
  User,
  Metal,
  Purity,
} from "../../src/backend/db";
import {
  createPayment,
  editPayment,
  cancelPayment,
  getPartyOutstanding,
  calculateCashDenominationsTotal,
} from "../../src/backend/services/payment-service";
import * as partyCreditSchema from "../../src/backend/db/ensure-party-credit";
import { getCashLedgerReport } from "../../src/backend/services/ledger-report-service";
import { CreatePaymentSchema } from "../../src/backend/validations/payment";
import { saveBankAccount } from "../../src/backend/services/bank-account-service";

describe("Bullion — Payment & Party Outstanding Engine (P0)", () => {
  let testUser: User;
  let supplier: Counterparty;
  let customer: Counterparty;
  let goldMetal: Metal;
  let gold24k: Purity;
  let expensePaymentId: string | undefined;
  let editBankId: string | undefined;
  const correctedPaymentIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();

    // Setup or find test user
    testUser = (await User.findOne()) || (await User.create({
      id: `usr_${Date.now()}`,
      name: "Test Cashier",
      email: `cashier_${Date.now()}@bullion.test`,
      role: "ADMIN",
    }));

    // Setup Metal & Purity
    goldMetal = (await Metal.findOne({ where: { code: "GOLD" } })) || (await Metal.create({
      code: "GOLD",
      name: "Gold",
      type: "GOLD",
      isActive: true,
    }));

    gold24k = (await Purity.findOne({ where: { metalId: goldMetal.id, label: "24K" } })) || (await Purity.create({
      metalId: goldMetal.id,
      label: "24K",
      fineness: "0.9990",
      isActive: true,
    }));

    // Setup Supplier & Customer
    supplier = await Counterparty.create({
      name: `Supplier Apex ${Date.now()}`,
      type: "SUPPLIER",
      phone: "9876500001",
      isActive: true,
    });

    customer = await Counterparty.create({
      name: `Customer Rahul ${Date.now()}`,
      type: "CUSTOMER",
      phone: "9876500002",
      isActive: true,
    });
  });

  afterAll(async () => {
    if (expensePaymentId) {
      await AuditLog.destroy({ where: { entityId: expensePaymentId } });
      await Payment.destroy({ where: { id: expensePaymentId } });
    }
    if (editBankId) {
      await BankLedger.destroy({ where: { bankAccountId: editBankId } });
    }
    await AuditLog.destroy({ where: { entityId: correctedPaymentIds } });
    // Clean test records
    await Payment.destroy({ where: { counterpartyId: [supplier.id, customer.id] } });
    if (editBankId) await BankAccount.destroy({ where: { id: editBankId } });
    await Purchase.destroy({ where: { counterpartyId: supplier.id } });
    await Sale.destroy({ where: { counterpartyId: customer.id } });
    await Counterparty.destroy({ where: { id: [supplier.id, customer.id] } });
  });

  it("posts a cash shop expense without a party, denomination count, or credit schema dependency", async () => {
    const date = "2026-11-11";
    const input = CreatePaymentSchema.parse({
      type: "PAYMENT_MADE",
      counterpartyId: null,
      amount: 2000,
      paymentMode: "CASH",
      date,
      voucherKind: "SHOP_EXPENSE",
      expenseCategory: "other",
      expenseSubcategory: "glass film",
    });
    const ensureCredit = vi.spyOn(partyCreditSchema, "ensurePartyCreditSchema")
      .mockRejectedValue(new Error("Party credit schema unavailable"));
    try {
      const expense = await createPayment({ ...input, createdById: testUser.id });
      expensePaymentId = expense.id;
      expect(expense.status).toBe("POSTED");
      expect(expense.counterpartyId).toBeNull();
      expect(expense.expenseSubcategory).toBe("glass film");
      expect(ensureCredit).not.toHaveBeenCalled();

      const edited = await editPayment(testUser.id, "ADMIN", expense.id, expense.updatedAt, "Improve expense details", {
        ...input, expenseSubcategory: "Window glass film", notes: "Front counter",
      });
      expect(edited).toEqual({ paymentNumber: expense.paymentNumber, replaced: false });
      await expense.reload();
      expect(expense.expenseSubcategory).toBe("Window glass film");
      expect(expense.notes).toBe("Front counter");
      expect(ensureCredit).not.toHaveBeenCalled();

      const ledger = await getCashLedgerReport({ dateFrom: date, dateTo: date });
      expect(ledger.rows.find((row) => row.paymentId === expense.id)).toMatchObject({
        status: "POSTED",
        cashOut: "2000.00",
      });
    } finally {
      ensureCredit.mockRestore();
    }
  });

  it("1. Cash denomination breakdown math calculates correct total", () => {
    const total = calculateCashDenominationsTotal({
      500: 10, // 5000
      200: 5,  // 1000
      100: 8,  // 800
      50: 4,   // 200
      20: 5,   // 100
      10: 10,  // 100
      coins: 50, // 50
    });
    expect(total.toString()).toBe("7250");
  });

  it("2. Blocks cash payment when physical denominations mismatch amount", async () => {
    await expect(
      createPayment({
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: "5000.00",
        paymentMode: "CASH",
        cashDenominations: { 500: 9 }, // 4500 != 5000
        createdById: testUser.id,
      })
    ).rejects.toThrow("Physical cash denominations total (₹4500) does not match payment amount (₹5000)");
  });

  it("3. Records a valid customer receipt with matching cash denominations", async () => {
    const receipt = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: "5000.00",
      paymentMode: "CASH",
      cashDenominations: { 500: 10 }, // 5000 == 5000
      notes: "Advance cash token",
      createdById: testUser.id,
    });

    expect(receipt.id).toBeDefined();
    expect(receipt.paymentNumber).toMatch(/^REC-\d{2}-\d{4}$/);
    expect(receipt.status).toBe("POSTED");
    expect(new Decimal(receipt.amount).toString()).toBe("5000");
  });

  it("4. Supports partial supplier payments against a ₹10,00,000 purchase until outstanding is ₹0", async () => {
    const { saveBankAccount } = await import("../../src/backend/services/bank-account-service");
    const { BankAccount, BankLedger } = await import("../../src/backend/db");
    const account = await saveBankAccount({
      accountName: `Pay Test ${Date.now()}`,
      bankName: "Test Bank",
      accountReference: `••••${Date.now().toString().slice(-4)}`,
      openingBalance: "0.00",
      isActive: true,
    });

    // Step 1: Create a purchase of ₹10,00,000
    const purchase = await Purchase.create({
      invoiceNumber: `INV-PUR-${Date.now()}`,
      date: new Date(),
      counterpartyId: supplier.id,
      supplierName: supplier.name,
      metalId: goldMetal.id,
      purityId: gold24k.id,
      weightGrams: "100.0000",
      ratePerGram: "10000.00",
      totalAmount: "1000000.00",
      paymentMode: "BANK_TRANSFER",
      status: "POSTED",
      createdById: testUser.id,
    });

    // Check initial outstanding
    let balance = await getPartyOutstanding(supplier.id);
    expect(balance.supplierPayableOutstanding.toString()).toBe("1000000");

    // Payment 1: ₹3,00,000
    await createPayment({
      type: "PAYMENT_MADE",
      counterpartyId: supplier.id,
      amount: "300000.00",
      paymentMode: "BANK_TRANSFER",
      bankAccountId: account.id,
      referenceNumber: "UTR-PART-1",
      linkedPurchaseId: purchase.id,
      createdById: testUser.id,
    });

    balance = await getPartyOutstanding(supplier.id);
    expect(balance.supplierPayableOutstanding.toString()).toBe("700000");

    // Payment 2: ₹2,00,000
    await createPayment({
      type: "PAYMENT_MADE",
      counterpartyId: supplier.id,
      amount: "200000.00",
      paymentMode: "BANK_TRANSFER",
      bankAccountId: account.id,
      referenceNumber: "UTR-PART-2",
      linkedPurchaseId: purchase.id,
      createdById: testUser.id,
    });

    balance = await getPartyOutstanding(supplier.id);
    expect(balance.supplierPayableOutstanding.toString()).toBe("500000");

    // Payment 3: ₹5,00,000 (Final installment)
    const p3 = await createPayment({
      type: "PAYMENT_MADE",
      counterpartyId: supplier.id,
      amount: "500000.00",
      paymentMode: "BANK_TRANSFER",
      bankAccountId: account.id,
      referenceNumber: "UTR-PART-3",
      linkedPurchaseId: purchase.id,
      createdById: testUser.id,
    });

    balance = await getPartyOutstanding(supplier.id);
    // Verified user acceptance example: Purchase ₹10,00,000 → ₹3L + ₹2L + ₹5L payments → Outstanding ₹0!
    expect(balance.supplierPayableOutstanding.toString()).toBe("0");

    // Step 2: Cancel/Reverse Payment 3 non-destructively
    const cancelledP3 = await cancelPayment(p3.id, testUser.id, "Cheque bounced / UTR rejected");
    expect(cancelledP3.status).toBe("CANCELLED");
    expect(cancelledP3.cancelReason).toBe("Cheque bounced / UTR rejected");

    // Reversal immediately restores the outstanding balance back to ₹5,00,000
    balance = await getPartyOutstanding(supplier.id);
    expect(balance.supplierPayableOutstanding.toString()).toBe("500000");

    await BankLedger.destroy({ where: { bankAccountId: account.id } });
    await Payment.destroy({ where: { bankAccountId: account.id } });
    await BankAccount.destroy({ where: { id: account.id } });
  });

  it("4b. Blocks bank payments without a bank account", async () => {
    await expect(
      createPayment({
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: "100.00",
        paymentMode: "BANK_TRANSFER",
        createdById: testUser.id,
      }),
    ).rejects.toThrow(/bank account/i);
  });

  it("5. Golden Rule: Reversing payment preserves record for audit and never deletes row", async () => {
    const { saveBankAccount } = await import("../../src/backend/services/bank-account-service");
    const { BankAccount, BankLedger } = await import("../../src/backend/db");
    const account = await saveBankAccount({
      accountName: `UPI Test ${Date.now()}`,
      bankName: "Test Bank",
      accountReference: `••••${Date.now().toString().slice(-4)}`,
      openingBalance: "0.00",
      isActive: true,
    });
    const payment = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: "15000.00",
      paymentMode: "UPI",
      bankAccountId: account.id,
      referenceNumber: "UPI-TEST-001",
      createdById: testUser.id,
    });

    await cancelPayment(payment.id, testUser.id, "Customer transaction reversal requested");

    const found = await Payment.findByPk(payment.id);
    expect(found).not.toBeNull();
    expect(found!.status).toBe("CANCELLED");
    expect(found!.cancelledAt).toBeInstanceOf(Date);

    await BankLedger.destroy({ where: { bankAccountId: account.id } });
    await Payment.destroy({ where: { id: payment.id } });
    await BankAccount.destroy({ where: { id: account.id } });
  });

  it("rewrites an edited payment in place and keeps the same posted voucher", async () => {
    const account = await saveBankAccount({
      accountName: "Correction test",
      bankName: "Test Bank",
      accountReference: `EDIT-${Date.now()}`,
      openingBalance: "0",
      isActive: true,
    });
    editBankId = account.id;
    const purchase = await Purchase.create({
      invoiceNumber: `EDIT-PUR-${Date.now()}`,
      date: new Date("2026-11-11"),
      counterpartyId: supplier.id,
      supplierName: supplier.name,
      metalId: goldMetal.id,
      purityId: gold24k.id,
      weightGrams: "1",
      ratePerGram: "250",
      totalAmount: "250",
      paymentMode: "BANK_TRANSFER",
      status: "POSTED",
      createdById: testUser.id,
    });
    const originalInput = {
      type: "PAYMENT_MADE" as const,
      counterpartyId: supplier.id,
      amount: "100",
      paymentMode: "BANK_TRANSFER" as const,
      bankAccountId: account.id,
      linkedPurchaseId: purchase.id,
      date: "2026-11-11",
      createdById: testUser.id,
    };
    const original = await createPayment(originalInput);
    correctedPaymentIds.push(original.id);
    await expect(editPayment(testUser.id, "STAFF", original.id, original.updatedAt, "Fix amount", originalInput))
      .rejects.toThrow(/not authorized/);
    await expect(editPayment(testUser.id, "ADMIN", original.id, original.updatedAt, "Fix account", {
      ...originalInput, bankAccountId: "invalid-account",
    })).rejects.toThrow(/bank account is unavailable/);
    expect((await original.reload()).status).toBe("POSTED");
    expect((await purchase.reload()).paymentDone).toBe(false);
    expect(await BankLedger.count({ where: { paymentId: original.id } })).toBe(1);

    const corrected = await editPayment(testUser.id, "ADMIN", original.id, original.updatedAt, "Correct amount and mode", {
      ...originalInput,
      amount: "250",
      paymentMode: "CASH",
      bankAccountId: null,
      cashDenominations: { 200: 1, 50: 1 },
      date: "2026-11-12",
    });
    expect(corrected.replaced).toBe(false);
    expect(corrected.paymentNumber).toBe(original.paymentNumber);
    await original.reload();
    expect(original.status).toBe("POSTED");
    expect(original.paymentMode).toBe("CASH");
    expect(original.cancelReason).toBeNull();
    expect(new Decimal(original.amount).toFixed(2)).toBe("250.00");
    expect(await Payment.count({ where: { linkedPurchaseId: purchase.id, status: "POSTED" } })).toBe(1);
    expect((await purchase.reload()).paymentDone).toBe(true);
    const ledger = await BankLedger.findAll({ where: { paymentId: original.id } });
    expect(ledger.map((row) => row.direction).sort()).toEqual(["CREDIT", "DEBIT"]);
    expect(new Set(ledger.map((row) => row.entryDate.toISOString())).size).toBe(1);

    const again = await editPayment(testUser.id, "ADMIN", original.id, original.updatedAt, "Correct amount again", {
      ...originalInput,
      amount: "200",
      paymentMode: "CASH",
      bankAccountId: null,
      cashDenominations: { 200: 1 },
    });
    expect(again.paymentNumber).toBe(original.paymentNumber);
    await original.reload();
    expect(original.status).toBe("POSTED");
    expect(new Decimal(original.amount).toFixed(2)).toBe("200.00");
  });
});
