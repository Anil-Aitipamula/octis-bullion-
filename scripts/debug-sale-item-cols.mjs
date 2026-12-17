import { Client } from "pg";

const needed = [
  "origin",
  "discountAmount",
  "otherCharges",
  "quantity",
  "unit",
  "calculatedWeight",
  "tdsAmount",
];

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
const result = await client.query(
  `select column_name from information_schema.columns
   where table_schema='public' and table_name='sale_item' order by 1`,
);
const have = new Set(result.rows.map((r) => r.column_name));
console.log("sale_item columns:", [...have].join(", "));
for (const name of needed) {
  console.log(name, have.has(name) ? "OK" : "MISSING");
}
await client.end();
