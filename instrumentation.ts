export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertProductionEnvironment } = await import("./src/shared/env/production");
  assertProductionEnvironment();
}
