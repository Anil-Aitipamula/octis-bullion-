import { sequelize } from "./sequelize";

export async function assertPostgresTables(tables: string[]) {
  for (const table of tables) {
    const [rows] = await sequelize.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = :table`,
      { replacements: { table } }
    );
    if ((rows as unknown[]).length === 0) {
      throw new Error(
        `${table} is missing. Apply supabase/migrations with the direct Supabase connection before using PostgreSQL.`
      );
    }
  }
}
