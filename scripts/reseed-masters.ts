/** Re-seed settings + Gold/Silver + standard purities after a wipe. Does not touch users. */
import "dotenv/config";
import { sequelize, AppSetting, Metal } from "../src/backend/db";

async function main() {
  await sequelize.authenticate();

  for (const s of [
    { key: "company.name", value: "Vibhava Gold" },
    {
      key: "company.address",
      value:
        "Shop no:3, Raja gopalachari street, opp Krishna Residency hotel, AMC complex, Governorpet, Vijayawada",
    },
    { key: "system.currency", value: "INR" },
    { key: "system.timezone", value: "Asia/Kolkata" },
  ]) {
    await AppSetting.upsert(s);
  }

  let gold = await Metal.findOne({ where: { code: "GOLD" } });
  if (!gold) {
    gold = await Metal.create({
      code: "GOLD",
      name: "Gold",
      type: "GOLD",
      isActive: true,
    });
  }

  let silver = await Metal.findOne({ where: { code: "SILVER" } });
  if (!silver) {
    silver = await Metal.create({
      code: "SILVER",
      name: "Silver",
      type: "SILVER",
      isActive: true,
    });
  }

  const { ensureStandardPurities } = await import(
    "../src/backend/services/ensure-standard-purities"
  );
  await ensureStandardPurities();

  const metalCount = await Metal.count();
  console.log(`Re-seeded masters. metals=${metalCount}`);
  await sequelize.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
