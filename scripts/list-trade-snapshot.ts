import "dotenv/config";
import mysql from "mysql2/promise";

async function snap(label: string, url: string) {
  const c = await mysql.createConnection(url);
  try {
    const [sales] = await c.query(
      "SELECT invoiceNumber, buyerName, status, totalAmount FROM sale ORDER BY createdAt DESC LIMIT 25",
    );
    const [purchases] = await c.query(
      "SELECT invoiceNumber, supplierName, status, totalAmount FROM purchase ORDER BY createdAt DESC LIMIT 25",
    );
    const [parties] = await c.query(
      "SELECT name, type FROM counterparty ORDER BY createdAt DESC LIMIT 40",
    );
    console.log(`\n=== ${label} ===`);
    console.log("sales", sales);
    console.log("purchases", purchases);
    console.log("parties", parties);
  } finally {
    await c.end();
  }
}

async function main() {
  const pass = encodeURIComponent(process.env.MYSQL_PASSWORD || "Anil@1234");
  await snap("bullion_db", `mysql://root:${pass}@127.0.0.1:3306/bullion_db`);
  await snap("bullion_test_db", `mysql://root:${pass}@127.0.0.1:3306/bullion_test_db`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
