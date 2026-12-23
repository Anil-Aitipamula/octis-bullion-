import Decimal from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AuditLog,
  BankAccount,
  BankLedger,
  Counterparty,
  ItemName,
  Metal,
  PartyCreditEntry,
  PartyWriteOff,
  Payment,
  Purchase,
  Purity,
  Sale,
  SaleItem,
  SaleRateHistory,
  StockMovement,
  User,
  sequelize,
} from "../../src/backend/db";
import { ensureItemNameSchema } from "../../src/backend/db/ensure-item-name";
import { ensurePartyCreditSchema } from "../../src/backend/db/ensure-party-credit";
import { ensurePaymentSchema } from "../../src/backend/db/ensure-payment";
import { ensurePurchaseSchema } from "../../src/backend/db/ensure-purchase";
import { ensureSaleItemSchema } from "../../src/backend/db/ensure-sale-item";
import { ensureSaleSchema } from "../../src/backend/db/ensure-sale";
import {
  cancelPayment,
  createPayment,
  editPayment,
  getPartyOutstanding,
} from "../../src/backend/services/payment-service";
import {
  attachPurchasePaymentSummaries,
  createAndPostPurchase,
  updatePurchase,
} from "../../src/backend/services/purchase-service";
import {
  attachSalePaymentSummaries,
  createAndPostSale,
  updateSale,
} from "../../src/backend/services/sale-service";
import { readRecordedTradeSettlement } from "../../src/backend/services/trade-settlement-correction";

const RUN_ID = `wo-reedit-${Date.now()}`;

async function computeBankBalance(bankAccountId: string): Promise<Decimal> {
  const account = await BankAccount.findByPk(bankAccountId);
  if (!account) throw new Error(`Bank account ${bankAccountId} not found`);
  const entries = await BankLedger.findAll({ where: { bankAccountId } });
  let bal = new Decimal(account.openingBalance || 0);
  for (const e of entries) {
    bal = e.direction === "CREDIT" ? bal.plus(e.amount || 0) : bal.minus(e.amount || 0);
  }
  return bal.toDecimalPlaces(2);
}

describe("Bill-wise write-off, overpayment store credit, Book For tracking & re-edit blockers", () => {
  let admin!: User;
  let customer!: Counterparty;
  let vendor!: Counterparty;
  let trackerParty!: Counterparty;
  let goldMetal!: Metal;
  let createdMetal = false;
  let purity!: Purity;
  let bankA!: BankAccount;
  let bankB!: BankAccount;
  const createdSaleIds: string[] = [];
  const createdPurchaseIds: string[] = [];
  const createdPaymentIds: string[] = [];

  beforeAll(async () => {
    await sequelize.authenticate();
    await ensurePurchaseSchema();
    await ensureSaleSchema();
    await ensureSaleItemSchema();
    await ensurePaymentSchema();
    await ensurePartyCreditSchema();
    await ensureItemNameSchema();

    admin = await User.create({
      id: `user-${RUN_ID}`,
      name: "WriteOff Admin",
      email: `admin-${RUN_ID}@test.local`,
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
    });

    const [metal, wasCreated] = await Metal.findOrCreate({
      where: { type: "GOLD" },
      defaults: { code: "GOLD", name: "Gold", type: "GOLD", isActive: true },
    });
    goldMetal = metal;
    createdMetal = wasCreated;

    purity = await Purity.create({
      metalId: goldMetal.id,
      label: `24K-${RUN_ID}`,
      fineness: "0.9990",
      isActive: true,
      sortOrder: 99,
    });

    customer = await Counterparty.create({
      name: `Test Customer ${RUN_ID}`,
      type: "CUSTOMER",
      isActive: true,
    });

    vendor = await Counterparty.create({
      name: `Test Vendor ${RUN_ID}`,
      type: "SUPPLIER",
      isActive: true,
    });

    trackerParty = await Counterparty.create({
      name: `Test Tracked Broker ${RUN_ID}`,
      type: "BOTH",
      isActive: true,
    });

    bankA = await BankAccount.create({
      accountName: `Bank A ${RUN_ID}`,
      bankName: "HDFC",
      accountReference: `HDFC-${RUN_ID}`,
      openingBalance: "10000.00",
      isActive: true,
    });

    bankB = await BankAccount.create({
      accountName: `Bank B ${RUN_ID}`,
      bankName: "ICICI",
      accountReference: `ICICI-${RUN_ID}`,
      openingBalance: "5000.00",
      isActive: true,
    });
  });

  afterAll(async () => {
    const partyIds = [customer.id, vendor.id, trackerParty.id];
    const bankIds = [bankA.id, bankB.id];

    await AuditLog.destroy({ where: { actorId: admin.id } }).catch(() => {});
    await BankLedger.destroy({ where: { bankAccountId: bankIds } }).catch(() => {});
    await PartyCreditEntry.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
    await PartyWriteOff.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
    if (createdPaymentIds.length > 0) {
      await Payment.destroy({ where: { id: createdPaymentIds } }).catch(() => {});
    }
    await Payment.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
    await StockMovement.destroy({ where: { createdById: admin.id } }).catch(() => {});
    if (createdSaleIds.length > 0) {
      await SaleItem.destroy({ where: { saleId: createdSaleIds } }).catch(() => {});
      await SaleRateHistory.destroy({ where: { saleId: createdSaleIds } }).catch(() => {});
      await Sale.destroy({ where: { id: createdSaleIds } }).catch(() => {});
    }
    if (createdPurchaseIds.length > 0) {
      await Purchase.destroy({ where: { id: createdPurchaseIds } }).catch(() => {});
    }
    await ItemName.destroy({ where: { createdById: admin.id } }).catch(() => {});
    await BankAccount.destroy({ where: { id: bankIds } }).catch(() => {});
    await Purity.destroy({ where: { id: purity.id } }).catch(() => {});
    if (createdMetal) {
      await Metal.destroy({ where: { id: goldMetal.id } }).catch(() => {});
    }
    await Counterparty.destroy({ where: { id: partyIds } }).catch(() => {});
    await User.destroy({ where: { id: admin.id } }).catch(() => {});
  });

  it("applies bill-wise write-off without polluting store credit, and keeps overpayment in store credit", async () => {
    // Stock-in + Vendor Purchase #1: total 1000 (10g @ 100), bookedFor trackerParty (pure tracking)
    const p1 = await createAndPostPurchase(admin.id, admin.role, {
      invoiceNumber: `PUR-${RUN_ID}-1`,
      date: new Date("2026-12-10T10:00:00Z"),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      bookedForCounterpartyId: trackerParty.id,
      bookedForName: trackerParty.name,
      metalId: goldMetal.id,
      purityId: purity.id,
      itemName: "Test 24K Bar",
      weightGrams: "50",
      ratePerGram: "20", // 1000.00
      rateType: "FIXED",
      paymentMode: "CASH",
      deliveryDone: true,
      paymentStatus: "PENDING",
    });
    createdPurchaseIds.push(p1.purchase.id);
    expect(p1.purchase.bookedForCounterpartyId).toBe(trackerParty.id);
    expect(p1.purchase.bookedForName).toBe(trackerParty.name);

    // Book For tracking must not create any payable/receivable on trackerParty
    const trackerSummaryBefore = await getPartyOutstanding(trackerParty.id);
    expect(new Decimal(trackerSummaryBefore.customerReceivableOutstanding).toNumber()).toBe(0);
    expect(new Decimal(trackerSummaryBefore.supplierPayableOutstanding).toNumber()).toBe(0);

    // Customer Sale: total 1000 (10g @ 100)
    const s1 = await createAndPostSale(admin.id, admin.role, {
      invoiceNumber: `SAL-${RUN_ID}-1`,
      date: new Date("2026-12-10T11:00:00Z"),
      buyerName: customer.name,
      counterpartyId: customer.id,
      bookedForCounterpartyId: trackerParty.id,
      bookedForName: trackerParty.name,
      metalId: goldMetal.id,
      purityId: purity.id,
      weightGrams: "10",
      ratePerGram: "100",
      rateType: "FIXED",
      paymentMode: "CASH",
      deliveryDone: true,
      paymentStatus: "PENDING",
    });
    createdSaleIds.push(s1.sale.id);

    // Pay 990 + write off 10 against bill s1 -> closes bill cleanly without Store Credit
    const recWo = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: 990,
      paymentMode: "CASH",
      linkedSaleId: s1.sale.id,
      writeOffAmount: "10",
      date: new Date("2026-12-10T12:00:00Z"),
      notes: "Bill-wise write-off 10",
      createdById: admin.id,
    });
    createdPaymentIds.push(recWo.id);

    expect(new Decimal(recWo.writeOffAmount || 0).toFixed(2)).toBe("10.00");

    const refreshedSale = await Sale.findByPk(s1.sale.id);
    expect(new Decimal(refreshedSale!.writeOffAmount || 0).toFixed(2)).toBe("10.00");
    expect(refreshedSale!.paymentDone).toBe(true);

    const refreshedCustomer = await Counterparty.findByPk(customer.id);
    expect(new Decimal(refreshedCustomer!.storeCreditBalance || 0).toFixed(2)).toBe("0.00");

    const custSummaryAfterWo = await getPartyOutstanding(customer.id);
    expect(new Decimal(custSummaryAfterWo.customerReceivableOutstanding).toFixed(2)).toBe("0.00");
    expect(
      custSummaryAfterWo.recentTransactions.some(
        (tx) => tx.type === "WRITE_OFF" && tx.reference.includes("Bill write-off"),
      ),
    ).toBe(true);

    // Edit payment to shrink write-off from 10 to 4 -> bill re-opens with 6 due, still 0 store credit
    const secondTruncatedUpdatedAt = new Date(
      Math.floor(new Date(recWo.updatedAt).getTime() / 1000) * 1000,
    );
    await editPayment(
      admin.id,
      admin.role,
      recWo.id,
      secondTruncatedUpdatedAt,
      "Adjust write-off to 4",
      {
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: 990,
        paymentMode: "CASH",
        linkedSaleId: s1.sale.id,
        writeOffAmount: "4",
        date: new Date("2026-12-10T12:00:00Z"),
        notes: "Adjusted write-off",
      },
    );
    const saleAfterEditWo = await Sale.findByPk(s1.sale.id);
    expect(new Decimal(saleAfterEditWo!.writeOffAmount || 0).toFixed(2)).toBe("4.00");
    expect(saleAfterEditWo!.paymentDone).toBe(false);

    // Cancel payment -> rolls back write-off cleanly to 0
    await cancelPayment(recWo.id, admin.id, "Reverse test receipt");
    const saleAfterCancel = await Sale.findByPk(s1.sale.id);
    expect(new Decimal(saleAfterCancel!.writeOffAmount || 0).toFixed(2)).toBe("0.00");
    expect(saleAfterCancel!.paymentDone).toBe(false);

    // Overpaying bill s1 with 1050 cash puts 50 into Store Credit
    const overPay = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: 1050,
      paymentMode: "CASH",
      linkedSaleId: s1.sale.id,
      date: new Date("2026-12-10T13:00:00Z"),
      createdById: admin.id,
    });
    createdPaymentIds.push(overPay.id);
    const customerAfterOverpay = await Counterparty.findByPk(customer.id);
    expect(new Decimal(customerAfterOverpay!.storeCreditBalance || 0).toFixed(2)).toBe("50.00");

    // Supplier Purchase #1: pay 980 + write off 20 against p1 -> closes purchase without Vendor Credit
    const payVendorWo = await createPayment({
      type: "PAYMENT_MADE",
      counterpartyId: vendor.id,
      amount: 980,
      paymentMode: "CASH",
      linkedPurchaseId: p1.purchase.id,
      writeOffAmount: "20",
      date: new Date("2026-12-10T14:00:00Z"),
      createdById: admin.id,
    });
    createdPaymentIds.push(payVendorWo.id);
    const p1Reloaded = await Purchase.findByPk(p1.purchase.id);
    expect(new Decimal(p1Reloaded!.writeOffAmount || 0).toFixed(2)).toBe("20.00");
    expect(p1Reloaded!.paymentDone).toBe(true);
    const vendorAfterWo = await Counterparty.findByPk(vendor.id);
    expect(new Decimal(vendorAfterWo!.vendorCreditBalance || 0).toFixed(2)).toBe("0.00");
  });

  it("allows sequential re-edits on bank and cash payments without BankLedger unique collisions", async () => {
    const bankPayment = await createPayment({
      type: "PAYMENT_RECEIVED",
      counterpartyId: customer.id,
      amount: 1000,
      paymentMode: "UPI",
      bankAccountId: bankA.id,
      date: new Date("2026-12-11T10:00:00Z"),
      notes: "Initial Bank A",
      createdById: admin.id,
    });
    createdPaymentIds.push(bankPayment.id);
    expect((await computeBankBalance(bankA.id)).toFixed(2)).toBe("11000.00");

    // Re-edit 1: Bank A -> Bank A (new amount 1200)
    await editPayment(
      admin.id,
      admin.role,
      bankPayment.id,
      bankPayment.updatedAt,
      "Edit 1 same bank new amount",
      {
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: 1200,
        paymentMode: "UPI",
        bankAccountId: bankA.id,
        date: new Date("2026-12-11T10:00:00Z"),
        notes: "Edit 1",
      },
    );
    expect((await computeBankBalance(bankA.id)).toFixed(2)).toBe("11200.00");

    // Re-edit 2: Bank A -> Bank B (1500)
    const after1 = await Payment.findByPk(bankPayment.id);
    await editPayment(
      admin.id,
      admin.role,
      bankPayment.id,
      after1!.updatedAt,
      "Edit 2 switch to Bank B",
      {
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: 1500,
        paymentMode: "BANK_TRANSFER",
        bankAccountId: bankB.id,
        date: new Date("2026-12-11T10:00:00Z"),
        notes: "Edit 2",
      },
    );
    expect((await computeBankBalance(bankA.id)).toFixed(2)).toBe("10000.00");
    expect((await computeBankBalance(bankB.id)).toFixed(2)).toBe("6500.00");

    // Re-edit 3: Bank B -> Cash (800)
    const after2 = await Payment.findByPk(bankPayment.id);
    await editPayment(
      admin.id,
      admin.role,
      bankPayment.id,
      after2!.updatedAt,
      "Edit 3 switch to Cash",
      {
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: 800,
        paymentMode: "CASH",
        bankAccountId: null,
        date: new Date("2026-12-11T10:00:00Z"),
        notes: "Edit 3",
      },
    );
    expect((await computeBankBalance(bankB.id)).toFixed(2)).toBe("5000.00");

    // Re-edit 4: Cash -> Bank A (900)
    const after3 = await Payment.findByPk(bankPayment.id);
    await editPayment(
      admin.id,
      admin.role,
      bankPayment.id,
      after3!.updatedAt,
      "Edit 4 switch back to Bank A",
      {
        type: "PAYMENT_RECEIVED",
        counterpartyId: customer.id,
        amount: 900,
        paymentMode: "RTGS_NEFT",
        bankAccountId: bankA.id,
        date: new Date("2026-12-11T10:00:00Z"),
        notes: "Edit 4",
      },
    );
    expect((await computeBankBalance(bankA.id)).toFixed(2)).toBe("10900.00");
  });

  it("allows consecutive re-edits on fixed purchases and sales and updates Book For cleanly", async () => {
    // Purchase setup: 10g @ 100 = 1000, paid 950 cash + 50 write-off
    const pur = await createAndPostPurchase(admin.id, admin.role, {
      invoiceNumber: `PUR-${RUN_ID}-REEDIT`,
      date: new Date("2026-12-12T10:00:00Z"),
      supplierName: vendor.name,
      counterpartyId: vendor.id,
      bookedForCounterpartyId: trackerParty.id,
      bookedForName: trackerParty.name,
      metalId: goldMetal.id,
      purityId: purity.id,
      weightGrams: "10",
      ratePerGram: "100",
      rateType: "FIXED",
      paymentMode: "CASH",
      deliveryDone: true,
      paymentStatus: "PAID",
      cashAmount: "950",
      writeOffAmount: "50",
    });
    createdPurchaseIds.push(pur.purchase.id);
    expect(pur.purchase.paymentDone).toBe(true);

    // Purchase re-edit #1 (passing unchanged ratePerGram on FIXED invoice, changing bookedForName & notes)
    const pEdit1 = await updatePurchase(admin.id, admin.role, pur.purchase.id, {
      invoiceNumber: `PUR-${RUN_ID}-REEDIT`,
      ratePerGram: String(pur.purchase.ratePerGram),
      rateType: "FIXED",
      bookedForCounterpartyId: null,
      bookedForName: "Walk-in Tracking Note",
      paymentDone: true,
      notes: "First purchase edit",
    });
    expect(pEdit1.purchase.bookedForCounterpartyId).toBeNull();
    expect(pEdit1.purchase.bookedForName).toBe("Walk-in Tracking Note");
    expect(pEdit1.purchase.paymentDone).toBe(true);

    // Purchase re-edit #2 immediately (reduce weight so total becomes 900 -> writeOff clamps <= 0 cleanly, deliveryDone stays true)
    const pEdit2 = await updatePurchase(admin.id, admin.role, pur.purchase.id, {
      weightGrams: "9",
      ratePerGram: String(pur.purchase.ratePerGram),
      bookedForCounterpartyId: customer.id,
      bookedForName: customer.name,
      notes: "Second consecutive purchase edit",
    });
    expect(pEdit2.purchase.bookedForCounterpartyId).toBe(customer.id);
    expect(new Decimal(pEdit2.purchase.totalAmount).toFixed(2)).toBe("900.00");
    expect(new Decimal(pEdit2.purchase.writeOffAmount || 0).toFixed(2)).toBe("0.00");

    // Sale setup: 5g @ 200 = 1000, paid 960 cash + 40 write-off
    const sal = await createAndPostSale(admin.id, admin.role, {
      invoiceNumber: `SAL-${RUN_ID}-REEDIT`,
      date: new Date("2026-12-12T11:00:00Z"),
      buyerName: customer.name,
      counterpartyId: customer.id,
      bookedForCounterpartyId: trackerParty.id,
      bookedForName: trackerParty.name,
      metalId: goldMetal.id,
      purityId: purity.id,
      weightGrams: "5",
      ratePerGram: "200",
      rateType: "FIXED",
      paymentMode: "CASH",
      deliveryDone: true,
      paymentStatus: "PAID",
      cashAmount: "960",
      writeOffAmount: "40",
    });
    createdSaleIds.push(sal.sale.id);
    expect(sal.sale.paymentDone).toBe(true);

    // Sale re-edit #1 (passing unchanged ratePerGram on FIXED invoice, changing Book For & makingCharge)
    const sEdit1 = await updateSale(admin.id, admin.role, sal.sale.id, {
      invoiceNumber: `SAL-${RUN_ID}-REEDIT`,
      ratePerGram: String(sal.sale.ratePerGram),
      rateType: "FIXED",
      makingCharge: "50",
      bookedForCounterpartyId: null,
      bookedForName: "Retail Counter Booking",
      notes: "First sale edit",
    });
    expect(sEdit1.sale.bookedForCounterpartyId).toBeNull();
    expect(sEdit1.sale.bookedForName).toBe("Retail Counter Booking");
    expect(new Decimal(sEdit1.sale.totalAmount).toFixed(2)).toBe("1050.00");

    // Sale re-edit #2 immediately (reduce weight to 4g -> total drops to 800, writeOff clamps cleanly to 0)
    const sEdit2 = await updateSale(admin.id, admin.role, sal.sale.id, {
      weightGrams: "4",
      makingCharge: "0",
      ratePerGram: String(sal.sale.ratePerGram),
      bookedForCounterpartyId: vendor.id,
      bookedForName: vendor.name,
      notes: "Second consecutive sale edit",
    });
    expect(sEdit2.sale.bookedForCounterpartyId).toBe(vendor.id);
    expect(new Decimal(sEdit2.sale.totalAmount).toFixed(2)).toBe("800.00");
    expect(new Decimal(sEdit2.sale.writeOffAmount || 0).toFixed(2)).toBe("0.00");

    // Tracked-only Book For references must leave vendor/trackerParty ledgers free of fake phantom amounts
    const trackerSummaryAfter = await getPartyOutstanding(trackerParty.id);
    expect(new Decimal(trackerSummaryAfter.customerReceivableOutstanding).toNumber()).toBe(0);
    expect(new Decimal(trackerSummaryAfter.supplierPayableOutstanding).toNumber()).toBe(0);
  });

  it("writes off ₹1 overpayment on ₹1,000 bill via writeOffAmount box without adding Store Credit (and supports edit/partial/cancel)", async () => {
    const cleanCustomer = await Counterparty.create({
      name: `Clean Customer ${RUN_ID}`,
      type: "CUSTOMER",
      isActive: true,
    });
    const cleanVendor = await Counterparty.create({
      name: `Clean Vendor ${RUN_ID}`,
      type: "SUPPLIER",
      isActive: true,
    });
    const cleanSaleIds: string[] = [];
    const cleanPurchaseIds: string[] = [];

    try {
      // 1. Linked /payments Receipt: 1,000 Sale, customer gives 1,001, user writes off 1 -> 0 Store Credit
      const sOver = await createAndPostSale(admin.id, admin.role, {
        invoiceNumber: `SAL-${RUN_ID}-EXCWO`,
        date: new Date("2026-12-13T10:00:00Z"),
        buyerName: cleanCustomer.name,
        counterpartyId: cleanCustomer.id,
        metalId: goldMetal.id,
        purityId: purity.id,
        weightGrams: "10",
        ratePerGram: "100", // 1000.00
        rateType: "FIXED",
        paymentMode: "CASH",
        deliveryDone: true,
        paymentStatus: "PENDING",
      });
      cleanSaleIds.push(sOver.sale.id);

      const recExWo = await createPayment({
        type: "PAYMENT_RECEIVED",
        counterpartyId: cleanCustomer.id,
        amount: 1001,
        paymentMode: "CASH",
        linkedSaleId: sOver.sale.id,
        writeOffAmount: "1",
        date: new Date("2026-12-13T10:05:00Z"),
        createdById: admin.id,
      });

      expect(new Decimal(recExWo.writeOffAmount || 0).toFixed(2)).toBe("0.00");
      expect(new Decimal(recExWo.excessWriteOffAmount || 0).toFixed(2)).toBe("1.00");

      const cust1 = await Counterparty.findByPk(cleanCustomer.id);
      expect(new Decimal(cust1!.storeCreditBalance || 0).toFixed(2)).toBe("0.00");
      const woPosted = await PartyWriteOff.findOne({
        where: { paymentId: recExWo.id, status: "POSTED" },
      });
      expect(woPosted).not.toBeNull();
      expect(new Decimal(woPosted!.amount).toFixed(2)).toBe("1.00");
      expect(woPosted!.book).toBe("PAYABLE");
      const outAfterExWo = await getPartyOutstanding(cleanCustomer.id);
      expect(outAfterExWo.netOutstanding.toFixed(2)).toBe("0.00");
      expect(outAfterExWo.storeCreditBalance.toFixed(2)).toBe("0.00");

      // Edit same payment: clear writeOffAmount ("0") -> ₹1 now goes into Store Credit!
      await editPayment(
        admin.id,
        admin.role,
        recExWo.id,
        recExWo.updatedAt,
        "Clear excess write-off so 1 rupee goes to store credit",
        {
          type: "PAYMENT_RECEIVED",
          counterpartyId: cleanCustomer.id,
          amount: 1001,
          paymentMode: "CASH",
          linkedSaleId: sOver.sale.id,
          writeOffAmount: null,
          date: new Date("2026-12-13T10:05:00Z"),
        },
      );
      const cust2 = await Counterparty.findByPk(cleanCustomer.id);
      expect(new Decimal(cust2!.storeCreditBalance || 0).toFixed(2)).toBe("1.00");
      const woAfterClear = await PartyWriteOff.count({
        where: { paymentId: recExWo.id, status: "POSTED" },
      });
      expect(woAfterClear).toBe(0);

      // Cancel payment -> Store Credit back to 0.00 and Sale sOver back to unpaid (1,000 due)
      await cancelPayment(recExWo.id, admin.id, "Reverse overpayment receipt");
      const outAfterCancel = await getPartyOutstanding(cleanCustomer.id);
      expect(outAfterCancel.storeCreditBalance.toFixed(2)).toBe("0.00");
      expect(outAfterCancel.netOutstanding.toFixed(2)).toBe("1000.00");

      // 2. Direct Sale: 1,000 bill, 1,001 cash, writeOffAmount: "1" -> ₹1 waived, 0 Store Credit, net stays 1000.00
      const sDirect = await createAndPostSale(admin.id, admin.role, {
        invoiceNumber: `SAL-${RUN_ID}-DIREXC`,
        date: new Date("2026-12-13T11:00:00Z"),
        buyerName: cleanCustomer.name,
        counterpartyId: cleanCustomer.id,
        metalId: goldMetal.id,
        purityId: purity.id,
        weightGrams: "10",
        ratePerGram: "100",
        rateType: "FIXED",
        paymentMode: "CASH",
        deliveryDone: true,
        paymentStatus: "PAID",
        cashAmount: "1001",
        writeOffAmount: "1",
      });
      cleanSaleIds.push(sDirect.sale.id);
      const [sDirectSummary] = await attachSalePaymentSummaries([
        (await Sale.findByPk(sDirect.sale.id))!.get({ plain: true }),
      ]);
      expect(sDirectSummary.paymentStatus).toBe("PAID");
      expect(sDirectSummary.amountPaid).toBe("1000.00");
      expect(sDirectSummary.excessWaived).toBe("1.00");
      expect(sDirectSummary.excessCredit).toBe("0.00");
      const directOut = await getPartyOutstanding(cleanCustomer.id);
      expect(directOut.storeCreditBalance.toFixed(2)).toBe("0.00");
      expect(directOut.netOutstanding.toFixed(2)).toBe("1000.00");

      // 3. Partial excess write-off on linked Purchase: 1,000 bill, paid 1,050, write-off 20 -> 30 Vendor Credit
      const pOver = await createAndPostPurchase(admin.id, admin.role, {
        invoiceNumber: `PUR-${RUN_ID}-PARTEXC`,
        date: new Date("2026-12-13T12:00:00Z"),
        supplierName: cleanVendor.name,
        counterpartyId: cleanVendor.id,
        metalId: goldMetal.id,
        purityId: purity.id,
        weightGrams: "10",
        ratePerGram: "100",
        rateType: "FIXED",
        paymentMode: "CASH",
        deliveryDone: true,
        paymentStatus: "PENDING",
      });
      cleanPurchaseIds.push(pOver.purchase.id);

      const payPartEx = await createPayment({
        type: "PAYMENT_MADE",
        counterpartyId: cleanVendor.id,
        amount: 1050,
        paymentMode: "CASH",
        linkedPurchaseId: pOver.purchase.id,
        writeOffAmount: "20",
        date: new Date("2026-12-13T12:05:00Z"),
        createdById: admin.id,
      });

      expect(new Decimal(payPartEx.excessWriteOffAmount || 0).toFixed(2)).toBe("20.00");
      const venAfter = await Counterparty.findByPk(cleanVendor.id);
      expect(new Decimal(venAfter!.vendorCreditBalance || 0).toFixed(2)).toBe("30.00");
      const venWo = await PartyWriteOff.findOne({
        where: { paymentId: payPartEx.id, status: "POSTED" },
      });
      expect(venWo).not.toBeNull();
      expect(new Decimal(venWo!.amount).toFixed(2)).toBe("20.00");
      expect(venWo!.book).toBe("RECEIVABLE");
      const [pOverSummary] = await attachPurchasePaymentSummaries([
        (await Purchase.findByPk(pOver.purchase.id))!.get({ plain: true }),
      ]);
      expect(pOverSummary.paymentStatus).toBe("PAID");
      expect(pOverSummary.amountPaid).toBe("1000.00");
      expect(pOverSummary.excessWaived).toBe("20.00");
      expect(pOverSummary.excessCredit).toBe("30.00");
    } finally {
      const partyIds = [cleanCustomer.id, cleanVendor.id];
      await PartyCreditEntry.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
      await PartyWriteOff.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
      await Payment.destroy({ where: { counterpartyId: partyIds } }).catch(() => {});
      if (cleanSaleIds.length > 0) {
        await StockMovement.destroy({ where: { saleId: cleanSaleIds } }).catch(() => {});
        await SaleItem.destroy({ where: { saleId: cleanSaleIds } }).catch(() => {});
        await Sale.destroy({ where: { id: cleanSaleIds } }).catch(() => {});
      }
      if (cleanPurchaseIds.length > 0) {
        await StockMovement.destroy({ where: { purchaseId: cleanPurchaseIds } }).catch(() => {});
        await Purchase.destroy({ where: { id: cleanPurchaseIds } }).catch(() => {});
      }
      await Counterparty.destroy({ where: { id: partyIds } }).catch(() => {});
    }
  });
  it("corrects a fixed purchase and replaces its mistaken bank posting in one save", async () => {
    const date = new Date("2026-12-14T10:00:00Z");
    const openingA = await computeBankBalance(bankA.id);
    const openingB = await computeBankBalance(bankB.id);
    const { purchase } = await createAndPostPurchase(admin.id, "ADMIN", {
      invoiceNumber: `PUR-${RUN_ID}-correction`, date, supplierName: vendor.name,
      counterpartyId: vendor.id, metalId: goldMetal.id, purityId: purity.id,
      weightGrams: "10", ratePerGram: "10000", rateType: "FIXED",
      paymentMode: "BANK_TRANSFER", bankAmount: "100000", bankAccountId: bankA.id,
    });
    createdPurchaseIds.push(purchase.id);
    const recorded = await readRecordedTradeSettlement({ trade: "purchase", document: purchase, book: "RECEIVABLE" });
    expect(recorded.bankAmount).toBe("100000.00");
    const corrected = await updatePurchase(admin.id, "ADMIN", purchase.id, {
      ratePerGram: "1000", settlementRevision: recorded.revision, cashAmount: "6500",
      bankAmount: "3000", bankAccountId: bankB.id, writeOffAmount: "500",
    });
    expect(corrected.purchase.rateStatus).toBe("FIXED");
    expect(new Decimal(corrected.purchase.totalAmount).toFixed(2)).toBe("10000.00");
    expect(corrected.purchase.paymentStatus).toBe("PAID");
    expect(corrected.purchase.writeOffAmount).toBe("500.00");
    expect((await computeBankBalance(bankA.id)).eq(openingA)).toBe(true);
    expect((await computeBankBalance(bankB.id)).eq(openingB.minus(3000))).toBe(true);
    const posted = await Payment.findAll({ where: { linkedPurchaseId: purchase.id, status: "POSTED" } });
    expect(posted.map((payment) => new Decimal(payment.amount).toFixed(2)).sort()).toEqual(["3000.00", "6500.00"]);

    await expect(updatePurchase(admin.id, "ADMIN", purchase.id, {
      ratePerGram: "1", settlementRevision: recorded.revision,
    })).rejects.toThrow(/settlement changed/i);
    const repriced = await updatePurchase(admin.id, "ADMIN", purchase.id, { ratePerGram: "900" });
    expect(new Decimal(repriced.purchase.totalAmount).toFixed(2)).toBe("9000.00");
    expect(repriced.purchase.writeOffAmount).toBe("0.00");
    expect(repriced.purchase.excessCredit).toBe("500.00");
    expect((await computeBankBalance(bankB.id)).eq(openingB.minus(3000))).toBe(true);
    const updated = await readRecordedTradeSettlement({ trade: "purchase", document: repriced.purchase, book: "RECEIVABLE" });
    const cleared = await updatePurchase(admin.id, "ADMIN", purchase.id, { settlementRevision: updated.revision });
    expect(cleared.purchase.amountPaid).toBe("0.00");
    expect(cleared.purchase.excessCredit).toBe("0.00");
    expect((await computeBankBalance(bankB.id)).eq(openingB)).toBe(true);
  });

  it("corrects prices per line on a posted multi-item sale and recalculates the receipt", async () => {
    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      date: new Date("2026-12-14T10:00:00Z"), buyerName: customer.name, counterpartyId: customer.id,
      rateType: "FIXED", paymentMode: "CASH", deliveryDone: false, cashAmount: "100000",
      items: [
        { metalId: goldMetal.id, purityId: purity.id, weightGrams: "10", ratePerGram: "9000" },
        { metalId: goldMetal.id, purityId: purity.id, weightGrams: "1", ratePerGram: "10000" },
      ],
    });
    createdSaleIds.push(sale.id);
    const lines = await SaleItem.findAll({ where: { saleId: sale.id }, order: [["lineNumber", "ASC"]] });
    const recorded = await readRecordedTradeSettlement({ trade: "sale", document: sale, book: "PAYABLE" });
    const corrected = await updateSale(admin.id, "ADMIN", sale.id, {
      settlementRevision: recorded.revision,
      cashAmount: "18000",
      itemPrices: [{
        id: lines[0].id, ratePerGram: "1000", makingCharge: "100", wastage: "",
        otherCharges: "", discountAmount: "", gstPct: "10", gstAmount: "",
      }],
    });
    expect(new Decimal(corrected.sale.totalAmount).toFixed(2)).toBe("21110.00");
    expect(corrected.sale.amountPaid).toBe("18000.00");
    expect(corrected.sale.paymentStatus).toBe("PARTIAL");
    await lines[0].reload();
    expect(new Decimal(lines[0].totalAmount).toFixed(2)).toBe("11110.00");
    expect(await StockMovement.count({ where: { saleId: sale.id } })).toBe(0);
  });

  it("rewrites a fully settled sale to partial or pending and updates the customer ledger", async () => {
    const openingBank = await computeBankBalance(bankA.id);
    const before = await getPartyOutstanding(customer.id);
    const { sale } = await createAndPostSale(admin.id, "ADMIN", {
      invoiceNumber: `SAL-${RUN_ID}-rewrite`,
      date: new Date("2026-12-14T10:00:00Z"),
      buyerName: customer.name,
      counterpartyId: customer.id,
      metalId: goldMetal.id,
      purityId: purity.id,
      weightGrams: "10",
      ratePerGram: "1000",
      rateType: "FIXED",
      paymentMode: "BANK_TRANSFER",
      deliveryDone: true,
      bankAmount: "10000",
      bankAccountId: bankA.id,
    });
    createdSaleIds.push(sale.id);
    const [postedSummary] = await attachSalePaymentSummaries([
      (await Sale.findByPk(sale.id))!.get({ plain: true }),
    ]);
    expect(postedSummary.paymentStatus).toBe("PAID");
    expect((await computeBankBalance(bankA.id)).eq(openingBank.plus(10000))).toBe(true);
    const paidOut = await getPartyOutstanding(customer.id);
    expect(paidOut.netOutstanding.eq(before.netOutstanding)).toBe(true);

    const recorded = await readRecordedTradeSettlement({ trade: "sale", document: sale, book: "PAYABLE" });
    const partial = await updateSale(admin.id, "ADMIN", sale.id, {
      settlementRevision: recorded.revision,
      cashAmount: "4000",
      bankAmount: "0",
    });
    expect(partial.sale.amountPaid).toBe("4000.00");
    expect(partial.sale.paymentStatus).toBe("PARTIAL");
    expect((await computeBankBalance(bankA.id)).eq(openingBank)).toBe(true);
    const partialOut = await getPartyOutstanding(customer.id);
    expect(partialOut.netOutstanding.eq(before.netOutstanding.plus(6000))).toBe(true);
    const postedPartial = await Payment.findAll({ where: { linkedSaleId: sale.id, status: "POSTED" } });
    expect(postedPartial.map((payment) => new Decimal(payment.amount).toFixed(2))).toEqual(["4000.00"]);

    const afterPartial = await readRecordedTradeSettlement({
      trade: "sale",
      document: (await Sale.findByPk(sale.id))!,
      book: "PAYABLE",
    });
    const cleared = await updateSale(admin.id, "ADMIN", sale.id, {
      settlementRevision: afterPartial.revision,
      cashAmount: "0",
      bankAmount: "0",
    });
    expect(cleared.sale.amountPaid).toBe("0.00");
    expect(cleared.sale.paymentStatus).toBe("PENDING");
    expect(await Payment.count({ where: { linkedSaleId: sale.id, status: "POSTED" } })).toBe(0);
    const pendingOut = await getPartyOutstanding(customer.id);
    expect(pendingOut.netOutstanding.eq(before.netOutstanding.plus(10000))).toBe(true);
  });
});
