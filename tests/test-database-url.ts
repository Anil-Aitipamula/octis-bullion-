/** Build the isolated Vitest URL. Always targets bullion_test_db, never bullion_db. */
export const TEST_DATABASE = "bullion_test_db";

export function buildTestDatabaseUrl(): string {
  const host = process.env.MYSQL_HOST || "127.0.0.1";
  const port = process.env.MYSQL_PORT || "3306";
  const user = process.env.MYSQL_USER || "root";
  const password = process.env.MYSQL_PASSWORD ?? "password";
  const encodedUser = encodeURIComponent(user);
  const encodedPassword = encodeURIComponent(password);
  return `mysql://${encodedUser}:${encodedPassword}@${host}:${port}/${TEST_DATABASE}`;
}
