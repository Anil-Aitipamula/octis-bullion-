import "dotenv/config";
import mysql from "mysql2/promise";

const SOURCE = process.env.MYSQL_DATABASE || "bullion_db";
const TARGET = "bullion_test_db";

async function main() {
  if (SOURCE === TARGET) {
    throw new Error("Source and target databases must differ.");
  }

  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    multipleStatements: true,
  });

  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${TARGET}\``);
    const [tables] = await connection.query(
      `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name`,
      [SOURCE],
    );
    const names = (tables as Array<{ name: string }>).map((row) => row.name);
    for (const name of names) {
      await connection.query(
        `CREATE TABLE IF NOT EXISTS \`${TARGET}\`.\`${name}\` LIKE \`${SOURCE}\`.\`${name}\``,
      );
    }
    console.log(`Ensured ${TARGET} with ${names.length} empty tables cloned from ${SOURCE}.`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
