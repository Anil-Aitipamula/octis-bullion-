/**
 * Remove unit-test leftovers from the shop DB (Multi/P2/RB parties and their trades).
 * Does not touch admin users or master metals/purities.
 */
import "dotenv/config";
import mysql from "mysql2/promise";

function inList(ids: string[]): [string, string[]] {
  if (ids.length === 0) return ["NULL", []];
  return [ids.map(() => "?").join(","), ids];
}

async function main() {
  const pass = encodeURIComponent(process.env.MYSQL_PASSWORD || "");
  const host = process.env.MYSQL_HOST || "127.0.0.1";
  const port = process.env.MYSQL_PORT || "3306";
  const user = encodeURIComponent(process.env.MYSQL_USER || "root");
  const target = process.env.CLEAR_DB || "bullion_test_db";
  if (target !== "bullion_db" && target !== "bullion_test_db") {
    throw new Error(`Refusing database "${target}".`);
  }
  const url = `mysql://${user}:${pass}@${host}:${port}/${target}`;
  console.log(`Clearing test trade data from ${target}...`);

  const c = await mysql.createConnection(url);
  try {
    const [parties] = await c.query<mysql.RowDataPacket[]>(
      `SELECT id, name FROM counterparty
       WHERE name LIKE 'Multi %'
          OR name LIKE 'P2 %'
          OR name LIKE 'RB %'`,
    );
    console.log(
      `Found ${parties.length} test parties:`,
      parties.map((p) => p.name),
    );
    const partyIds = parties.map((p) => String(p.id));
    const [partyPh, partyParams] = inList(partyIds);

    const [sales] = await c.query<mysql.RowDataPacket[]>(
      `SELECT id, invoiceNumber, buyerName FROM sale
       WHERE buyerName LIKE 'Multi %'
          OR buyerName LIKE 'P2 %'
          OR buyerName LIKE 'RB %'
          OR invoiceNumber LIKE 'SAL-MIX%'
          OR invoiceNumber LIKE 'SAL-ONE%'
          OR invoiceNumber LIKE 'SAL-P2%'
          OR invoiceNumber LIKE 'RB-%'
          ${partyIds.length ? `OR counterpartyId IN (${partyPh})` : ""}`,
      partyParams,
    );
    console.log(
      `Found ${sales.length} test sales:`,
      sales.map((s) => s.invoiceNumber),
    );
    const saleIds = sales.map((s) => String(s.id));
    const [salePh, saleParams] = inList(saleIds);

    const [purchases] = await c.query<mysql.RowDataPacket[]>(
      `SELECT id, invoiceNumber, supplierName FROM purchase
       WHERE supplierName LIKE 'Multi %'
          OR supplierName LIKE 'P2 %'
          OR invoiceNumber LIKE 'PUR-M%'
          OR invoiceNumber LIKE 'PUR-P2%'
          OR invoiceNumber LIKE 'PUR-MG%'
          OR invoiceNumber LIKE 'PUR-MS%'
          ${partyIds.length ? `OR counterpartyId IN (${partyPh})` : ""}`,
      partyParams,
    );
    console.log(
      `Found ${purchases.length} test purchases:`,
      purchases.map((p) => p.invoiceNumber),
    );
    const purchaseIds = purchases.map((p) => String(p.id));
    const [purchasePh, purchaseParams] = inList(purchaseIds);

    const paymentClauses: string[] = [];
    const paymentParams: string[] = [];
    if (partyIds.length) {
      paymentClauses.push(`counterparty_id IN (${partyPh})`);
      paymentParams.push(...partyParams);
    }
    if (saleIds.length) {
      paymentClauses.push(`linked_sale_id IN (${salePh})`);
      paymentParams.push(...saleParams);
    }
    if (purchaseIds.length) {
      paymentClauses.push(`linked_purchase_id IN (${purchasePh})`);
      paymentParams.push(...purchaseParams);
    }

    let paymentIds: string[] = [];
    if (paymentClauses.length) {
      const [payments] = await c.query<mysql.RowDataPacket[]>(
        `SELECT id FROM payment WHERE ${paymentClauses.join(" OR ")}`,
        paymentParams,
      );
      paymentIds = payments.map((p) => String(p.id));
      console.log(`Found ${payments.length} linked payments`);
    }
    const [paymentPh, paymentBind] = inList(paymentIds);

    await c.query("SET FOREIGN_KEY_CHECKS = 0");

    if (saleIds.length) {
      await c.query(`DELETE FROM sale_rate_history WHERE saleId IN (${salePh})`, saleParams);
      try {
        await c.query(`DELETE FROM rate_block_fulfillment WHERE saleId IN (${salePh})`, saleParams);
      } catch {
        /* table may lack saleId */
      }
      await c.query(`DELETE FROM stock_movement WHERE saleId IN (${salePh})`, saleParams);
      await c.query(`DELETE FROM sale_item WHERE saleId IN (${salePh})`, saleParams);
    }
    if (purchaseIds.length) {
      await c.query(`DELETE FROM stock_movement WHERE purchaseId IN (${purchasePh})`, purchaseParams);
    }
    if (paymentIds.length) {
      try {
        await c.query(`DELETE FROM bank_ledger WHERE payment_id IN (${paymentPh})`, paymentBind);
      } catch {
        try {
          await c.query(`DELETE FROM bank_ledger WHERE paymentId IN (${paymentPh})`, paymentBind);
        } catch {
          /* optional */
        }
      }
      await c.query(`DELETE FROM payment WHERE id IN (${paymentPh})`, paymentBind);
    }
    if (saleIds.length) {
      await c.query(`DELETE FROM sale WHERE id IN (${salePh})`, saleParams);
    }
    if (purchaseIds.length) {
      await c.query(`DELETE FROM purchase WHERE id IN (${purchasePh})`, purchaseParams);
    }

    if (partyIds.length) {
      try {
        const [blocks] = await c.query<mysql.RowDataPacket[]>(
          `SELECT id FROM rate_block WHERE counterpartyId IN (${partyPh})`,
          partyParams,
        );
        const blockIds = blocks.map((b) => String(b.id));
        if (blockIds.length) {
          const [blockPh, blockParams] = inList(blockIds);
          await c.query(`DELETE FROM rate_block_fulfillment WHERE rateBlockId IN (${blockPh})`, blockParams);
          await c.query(`DELETE FROM rate_block WHERE id IN (${blockPh})`, blockParams);
        }
      } catch (e) {
        console.warn("rate_block cleanup skipped:", (e as Error).message);
      }
      await c.query(`DELETE FROM counterparty WHERE id IN (${partyPh})`, partyParams);
    }

    await c.query("SET FOREIGN_KEY_CHECKS = 1");

    const [leftSales] = await c.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM sale
       WHERE buyerName LIKE 'Multi %' OR buyerName LIKE 'P2 %' OR buyerName LIKE 'RB %'`,
    );
    const [leftPurchases] = await c.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM purchase
       WHERE supplierName LIKE 'Multi %' OR supplierName LIKE 'P2 %'`,
    );
    const [leftParties] = await c.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM counterparty
       WHERE name LIKE 'Multi %' OR name LIKE 'P2 %' OR name LIKE 'RB %'`,
    );
    console.log("Remaining test sales:", leftSales[0]?.n);
    console.log("Remaining test purchases:", leftPurchases[0]?.n);
    console.log("Remaining test parties:", leftParties[0]?.n);
    console.log("DONE");
  } finally {
    await c.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
