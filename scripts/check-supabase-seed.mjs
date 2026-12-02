import { Client } from "pg";

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
const users = await client.query('select id, email, role from "user"');
const accounts = await client.query('select id, "userId", "providerId" from account');
const metals = await client.query("select code, name from metal");
console.log({ users: users.rows, accounts: accounts.rows, metals: metals.rows });
await client.end();
