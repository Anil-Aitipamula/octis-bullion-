import { afterAll } from "vitest";
import { sequelize } from "../src/backend/db/sequelize";

const databaseName = new URL(process.env.DATABASE_URL ?? "").pathname.replace(/^\//, "");
console.log(`[vitest] database=${databaseName}`);

afterAll(async () => {
  await sequelize.close();
});
