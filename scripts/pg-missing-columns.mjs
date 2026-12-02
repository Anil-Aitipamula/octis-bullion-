import { Client } from "pg";

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
for (const table of ["purchase", "sale"]) {
  const result = await client.query(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1
     order by column_name`,
    [table],
  );
  console.log(table + ":", result.rows.map((row) => row.column_name).join(", "));
}
await client.end();
